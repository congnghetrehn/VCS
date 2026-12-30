// Import wizard 5 bước (M2 §10.1, P2.8 commit 6).
// (1) tải file & chọn sheet; (2) header/vùng dữ liệu + xem trước 50 dòng;
// (3) mapping cột (gợi ý + sửa, lưu profile ở commit); (4) kết quả kiểm
// tra — bảng diagnostic lọc mức/mã, click nhảy tới dòng nguồn, nút "sửa
// nhanh" cho IO-W002; (5) diff và Commit.
// P6.7.4: lớp trình bày theo mock (Stepper/card/bảng/badge/chip/thanh
// hành động dính đáy một primary mỗi bước), logic/testid giữ nguyên.
// State wizard giữ local trong component; mọi tính toán nặng ở server qua
// session (OQ-382/383). Không hot reload (OQ-384): sau commit hiện banner
// khởi động lại server. Session hết hạn (410) → báo + về bước 1.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CircleCheck,
  ClipboardCheck,
  Download,
  Eye,
  GitCompareArrows,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import type { Diagnostic } from '@vcs/schemas';
import {
  createImportClient,
  ImportApiError,
  type CommitResult,
  type DiffResult,
  type MappingResult,
  type SheetResult,
  type ValidateResult,
} from '../api/import.js';
import { t, type Lang } from '../i18n/index.js';
import { useDirtyGuard } from '../router/router-react.js';
import { Button, buttonClassName } from '../ui/Button.js';
import {
  Card,
  InfoChip,
  legacyRowClass,
  legacyTableClass,
  legacyTableWrapClass,
  legacyTdClass,
  legacyThClass,
} from '../ui/InfoChip.js';
import { StatusBadge, type StatusKind } from '../ui/StatusBadge.js';
import { Stepper } from '../ui/Stepper.js';

/** Độ tin cậy gợi ý mapping → kind badge (icon + chữ, không chỉ màu). */
export function confidenceKind(confidence: string): StatusKind {
  if (confidence === 'high') return 'ok';
  if (confidence === 'medium') return 'warn';
  return 'error';
}

/**
 * Danh sách field mapping CỐ ĐỊNH bước 3 — 14 canonical field §4.4/§8.3
 * (khớp `canonicalFieldSchema` ở @vcs/schemas; khai lại tại đây để
 * không kéo schema runtime vào bundle web, unit test khóa khớp). Bảng luôn
 * render đủ danh sách này: field bỏ gán + Áp dụng vẫn còn hàng select
 * rỗng để gán lại, field server chưa gợi ý vẫn gán tay được (gate
 * P6.7.4 đợt 1 — trước đây render Object.keys(mapping) nên hàng biến
 * mất sau khi bỏ gán).
 */
export const IMPORT_MAPPING_FIELDS: readonly string[] = [
  'tag',
  'description',
  'signalType',
  'address',
  'controller',
  'engMin',
  'engMax',
  'unit',
  'equipment',
  'polarity',
  'rack',
  'slot',
  'channel',
  'module',
];

/** Field render bước 3: danh sách cố định + field lạ server trả (nếu
 *  có) nối cuối — không giấu field nào server đang giữ. */
export function mappingFields(
  applied: Record<string, string>,
  edited: Record<string, string>,
): string[] {
  const fields = [...IMPORT_MAPPING_FIELDS];
  for (const field of [...Object.keys(applied), ...Object.keys(edited)]) {
    if (!fields.includes(field)) fields.push(field);
  }
  return fields;
}

/** Mapping gửi server: bỏ field chưa gán ('' = không gán). */
export function normalizedMapping(edited: Record<string, string>): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const [field, column] of Object.entries(edited)) {
    if (column !== '') mapping[field] = column;
  }
  return mapping;
}

/**
 * Mapping đang sửa khác mapping ĐÃ ÁP trên server chưa? '' và thiếu
 * key đều là chưa gán. Dirty = chưa bấm Áp dụng: Tiếp tục phải khóa,
 * không validate mapping cũ im lặng (gate P6.7.4 đợt 1).
 */
export function isMappingDirty(
  edited: Record<string, string>,
  applied: Record<string, string>,
): boolean {
  const fields = new Set([...Object.keys(edited), ...Object.keys(applied)]);
  for (const field of fields) {
    if ((edited[field] ?? '') !== (applied[field] ?? '')) return true;
  }
  return false;
}

type Step = 1 | 2 | 3 | 4 | 5;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('không đọc được file'));
    };
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('không đọc được file'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma === -1 ? result : result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

function formatCell(v: string | number | boolean | null): string {
  if (v === null) return '';
  return String(v);
}

export function ImportWizard({ lang }: { lang: Lang }) {
  const api = useMemo(() => createImportClient(), []);
  const [step, setStep] = useState<Step>(1);
  const [fileName, setFileName] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [detectedSheet, setDetectedSheet] = useState<string | null>(null);
  const [sheet, setSheet] = useState('');
  const [sheetData, setSheetData] = useState<SheetResult | null>(null);
  const [mappingData, setMappingData] = useState<MappingResult | null>(null);
  const [editedMapping, setEditedMapping] = useState<Record<string, string>>({});
  const [validateData, setValidateData] = useState<ValidateResult | null>(null);
  const [diffData, setDiffData] = useState<DiffResult | null>(null);
  const [commitData, setCommitData] = useState<CommitResult | null>(null);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning' | 'info'>('all');
  const [codeFilter, setCodeFilter] = useState<string>('all');
  const [selectedDiag, setSelectedDiag] = useState<Diagnostic | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetAll(): void {
    setStep(1);
    setFileName('');
    setSessionId(null);
    setSheets([]);
    setDetectedSheet(null);
    setSheet('');
    setSheetData(null);
    setMappingData(null);
    setEditedMapping({});
    setValidateData(null);
    setDiffData(null);
    setCommitData(null);
    setSeverityFilter('all');
    setCodeFilter('all');
    setSelectedDiag(null);
    setError(null);
  }

  function handleError(err: unknown): void {
    if (err instanceof ImportApiError && err.status === 410) {
      setError(t(lang, 'import.sessionExpired'));
      resetAll();
      setError(t(lang, 'import.sessionExpired'));
      return;
    }
    setError(err instanceof Error ? err.message : t(lang, 'import.error'));
  }

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      handleError(err);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onFilePicked(file: File | undefined): Promise<void> {
    if (file === undefined) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setError(t(lang, 'import.badExtension'));
      return;
    }
    const base64 = await run(() => readFileAsBase64(file));
    if (base64 === null) return;
    const created = await run(() => api.createSession(file.name, base64));
    if (created === null) return;
    setFileName(file.name);
    setSessionId(created.sessionId);
    setSheets(created.sheets);
    setDetectedSheet(created.detectedSheet);
    setSheet(created.detectedSheet ?? created.sheets[0] ?? '');
  }

  async function onCancel(): Promise<void> {
    if (sessionId !== null) {
      await api.deleteSession(sessionId).catch(() => undefined);
    }
    resetAll();
  }

  async function goStep2(): Promise<void> {
    if (sessionId === null) return;
    if (sheets.length > 0 && sheet === '') {
      setError(t(lang, 'import.selectSheetFirst'));
      return;
    }
    const res = await run(() =>
      api.selectSheet(sessionId, sheets.length === 0 ? undefined : sheet),
    );
    if (res === null) return;
    setSheetData(res);
    setStep(2);
  }

  async function goStep3(): Promise<void> {
    if (sessionId === null) return;
    const res = await run(() => api.applyMapping(sessionId));
    if (res === null) return;
    setMappingData(res);
    setEditedMapping({ ...res.mapping });
    setStep(3);
  }

  async function onApplyMapping(): Promise<void> {
    if (sessionId === null) return;
    const res = await run(() => api.applyMapping(sessionId, normalizedMapping(editedMapping)));
    if (res === null) return;
    setMappingData(res);
    setEditedMapping({ ...res.mapping });
  }

  async function goStep4(): Promise<void> {
    if (sessionId === null) return;
    // Chốt chặn cứng ngoài disabled ở nút: mapping sửa chưa Áp dụng
    // thì không validate mapping cũ trên server im lặng.
    if (mappingData !== null && isMappingDirty(editedMapping, mappingData.mapping)) {
      setError(t(lang, 'import.mappingDirty'));
      return;
    }
    const res = await run(() => api.validate(sessionId));
    if (res === null) return;
    setValidateData(res);
    setSelectedDiag(null);
    setStep(4);
  }

  async function onQuickfix(row: number): Promise<void> {
    if (sessionId === null) return;
    const res = await run(() => api.quickfix(sessionId, row, 'IO-W002'));
    if (res === null) return;
    setValidateData(res);
  }

  async function goStep5(): Promise<void> {
    if (sessionId === null) return;
    const res = await run(() => api.diff(sessionId));
    if (res === null) return;
    setDiffData(res);
    setStep(5);
  }

  async function onCommit(): Promise<void> {
    if (sessionId === null) return;
    const res = await run(() => api.commit(sessionId));
    if (res === null) return;
    setCommitData(res);
  }

  const filteredDiagnostics = useMemo(() => {
    if (validateData === null) return [];
    return validateData.diagnostics.filter((d) => {
      if (severityFilter !== 'all' && d.severity !== severityFilter) return false;
      if (codeFilter !== 'all' && d.code !== codeFilter) return false;
      return true;
    });
  }, [validateData, severityFilter, codeFilter]);

  const codeOptions = useMemo(() => {
    if (validateData === null) return [];
    return Object.keys(validateData.stats.diagnosticsByCode).sort();
  }, [validateData]);

  const selectedLine = selectedDiag?.line ?? null;

  // Click diagnostic → nhảy tới dòng nguồn trong bảng xem trước (bước 4).
  useEffect(() => {
    if (selectedLine === null) return;
    document
      .getElementById(`import-preview-row-${String(selectedLine)}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedLine]);

  const stepLabels: Record<Step, string> = {
    1: t(lang, 'import.step1Short'),
    2: t(lang, 'import.step2Short'),
    3: t(lang, 'import.step3Short'),
    4: t(lang, 'import.step4Short'),
    5: t(lang, 'import.step5Short'),
  };
  const nextLabel = (next: Step): string => `${t(lang, 'import.next')}: ${stepLabels[next]}`;

  /** Thanh hành động dính đáy: Quay lại ghost + một primary duy nhất
   * (nhãn nêu bước đích), Hủy phiên import danger-outline tách phải. */
  const actionBar = (opts: {
    back?: { testId: string; onClick: () => void };
    primary: { testId: string; label: string; disabled?: boolean; onClick: () => void };
    /** Lý do primary bị khóa, hiện ngay cạnh nút + aria-describedby. */
    notice?: { id: string; testId: string; text: string };
    cancelDisabled?: boolean;
  }): ReactNode => (
    <div
      data-testid="import-action-bar"
      className="sticky bottom-0 z-20 -mx-4 mt-auto flex flex-wrap items-center gap-2 border-t border-line bg-surface px-4 py-3"
    >
      {opts.back !== undefined && (
        <Button
          variant="ghost"
          data-testid={opts.back.testId}
          disabled={busy}
          onClick={opts.back.onClick}
        >
          <ArrowLeft aria-hidden="true" size={16} />
          {t(lang, 'import.back')}
        </Button>
      )}
      <Button
        variant="primary"
        data-testid={opts.primary.testId}
        disabled={busy || opts.primary.disabled === true}
        aria-describedby={opts.notice?.id}
        onClick={opts.primary.onClick}
      >
        {opts.primary.label}
        <ArrowRight aria-hidden="true" size={16} />
      </Button>
      {opts.notice !== undefined && (
        <span
          id={opts.notice.id}
          data-testid={opts.notice.testId}
          role="status"
          className="flex items-center gap-1.5 font-semibold text-warn"
        >
          <TriangleAlert aria-hidden="true" size={16} />
          {opts.notice.text}
        </span>
      )}
      <Button
        variant="danger-outline"
        className="ml-auto"
        data-testid="import-cancel"
        disabled={busy || opts.cancelDisabled === true}
        onClick={() => void onCancel()}
      >
        <X aria-hidden="true" size={16} />
        {t(lang, 'import.cancel')}
      </Button>
    </div>
  );

  const selectClass =
    'min-h-11 rounded-lg border border-line bg-surface px-2 text-ink disabled:text-muted';

  /** Bước 3: mapping sửa chưa Áp dụng → khóa Tiếp tục kèm lý do. */
  const mappingDirty = mappingData !== null && isMappingDirty(editedMapping, mappingData.mapping);
  // Dirty guard (OQ-712): mapping đã sửa chưa áp dụng, hoặc phiên
  // import đang dở (đã qua bước chọn file, chưa commit) → rời màn
  // mất phiên, phải hỏi.
  useDirtyGuard(
    'legacy-import',
    mappingDirty || (sessionId !== null && commitData === null && step > 1),
  );

  return (
    <section
      aria-label={t(lang, 'import.title')}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3"
    >
      <h2 className="text-xl font-bold text-ink">{t(lang, 'import.title')}</h2>
      <Stepper
        testId="import-steps"
        testIdPrefix="import-step"
        ariaLabel={t(lang, 'import.title')}
        currentIndex={step - 1}
        items={([1, 2, 3, 4, 5] as const).map((n) => ({
          id: String(n),
          label: stepLabels[n],
        }))}
      />
      {error !== null && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg bg-err-bg px-4 py-2 text-err"
          role="alert"
        >
          <span data-testid="import-error">
            {t(lang, 'import.error')}: {error}
          </span>
          <Button
            variant="ghost"
            size="desktop"
            onClick={() => {
              setError(null);
            }}
          >
            {t(lang, 'error.dismiss')}
          </Button>
        </div>
      )}
      {busy && (
        <p data-testid="import-loading" role="status" className="text-sm text-muted">
          {t(lang, 'import.loading')}
        </p>
      )}

      {step === 1 && (
        <>
          <Card
            icon={<Upload aria-hidden="true" size={18} />}
            title={stepLabels[1]}
            hint={t(lang, 'import.fileHint')}
          >
            <div className="flex flex-col gap-3">
              <label className="flex flex-wrap items-center gap-2 font-semibold">
                {t(lang, 'import.chooseFile')}
                <input
                  data-testid="import-file-input"
                  type="file"
                  accept=".xlsx,.csv"
                  disabled={busy}
                  className="min-h-11 rounded-lg border border-line bg-surface px-2 py-2 font-normal"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void onFilePicked(file);
                  }}
                />
              </label>
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <a
                  data-testid="import-download-template"
                  href="/api/v1/import/template"
                  download="io-list-template.xlsx"
                  className={buttonClassName('secondary', 'desktop')}
                >
                  <Download aria-hidden="true" size={16} />
                  {t(lang, 'import.downloadTemplate')}
                </a>
                <span className="text-muted">{t(lang, 'import.downloadTemplateHint')}</span>
              </p>
              {fileName !== '' && (
                <p>
                  <span
                    data-testid="import-file-name"
                    className="inline-flex min-h-9 items-center rounded-lg border border-notice-info-border bg-notice-info-bg px-3 py-1 font-mono text-sm font-semibold text-notice-info-fg"
                  >
                    {fileName}
                  </span>
                </p>
              )}
              {sheets.length > 0 && (
                <label className="flex flex-wrap items-center gap-2 font-semibold">
                  {t(lang, 'import.sheets')}
                  <select
                    data-testid="import-sheet-select"
                    value={sheet}
                    disabled={busy}
                    className={selectClass}
                    onChange={(e) => {
                      setSheet(e.target.value);
                    }}
                  >
                    {sheets.map((s) => (
                      <option key={s} value={s}>
                        {s}
                        {s === detectedSheet ? ` (${t(lang, 'import.detectedSheet')})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </Card>
          {actionBar({
            primary: {
              testId: 'import-next-1',
              label: nextLabel(2),
              disabled: sessionId === null,
              onClick: () => void goStep2(),
            },
            cancelDisabled: sessionId === null,
          })}
        </>
      )}

      {step === 2 && sheetData !== null && (
        <>
          <Card
            icon={<Eye aria-hidden="true" size={18} />}
            title={stepLabels[2]}
            hint={`${t(lang, 'import.columns')}: ${sheetData.columns.join(', ')}`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <InfoChip
                  label={t(lang, 'import.headerRow')}
                  value={<span data-testid="import-header-row">{sheetData.headerRow ?? '—'}</span>}
                />
                <InfoChip
                  label={t(lang, 'import.firstDataRow')}
                  value={sheetData.firstDataRow ?? '—'}
                />
                <InfoChip
                  label={t(lang, 'import.totalRows')}
                  value={<span data-testid="import-total-rows">{sheetData.totalRows}</span>}
                />
                <span data-testid="import-columns" className="sr-only">
                  {sheetData.columns.join(', ')}
                </span>
              </div>
              <h4 className="font-semibold">{t(lang, 'import.preview')}</h4>
              <div className={`${legacyTableWrapClass} max-h-96`}>
                <table data-testid="import-preview" className={legacyTableClass}>
                  <thead>
                    <tr>
                      <th className={legacyThClass}>#</th>
                      {sheetData.columns.map((c) => (
                        <th key={c} className={legacyThClass}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheetData.preview.map((row, i) => {
                      const fileRow = (sheetData.firstDataRow ?? 0) + i;
                      return (
                        <tr key={fileRow} className={legacyRowClass}>
                          <td className={`${legacyTdClass} text-muted tabular-nums`}>{fileRow}</td>
                          {row.map((cell, j) => (
                            <td key={j} className={`${legacyTdClass} whitespace-nowrap`}>
                              {formatCell(cell) === '' ? (
                                <span className="text-muted">—</span>
                              ) : (
                                formatCell(cell)
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
          {actionBar({
            back: {
              testId: 'import-back-2',
              onClick: () => {
                setStep(1);
              },
            },
            primary: {
              testId: 'import-next-2',
              label: nextLabel(3),
              onClick: () => void goStep3(),
            },
          })}
        </>
      )}

      {step === 3 && mappingData !== null && sheetData !== null && (
        <>
          <Card
            icon={<ArrowLeftRight aria-hidden="true" size={18} />}
            title={t(lang, 'import.mapping')}
            hint={t(lang, 'import.mappingHint')}
          >
            <div className="flex flex-col gap-3">
              <div className={legacyTableWrapClass}>
                <table data-testid="import-mapping-table" className={legacyTableClass}>
                  <thead>
                    <tr>
                      <th className={legacyThClass}>{t(lang, 'import.field')}</th>
                      <th className={legacyThClass}>{t(lang, 'import.column')}</th>
                      <th className={legacyThClass}>{t(lang, 'import.suggested')}</th>
                      <th className={legacyThClass}>{t(lang, 'import.confidence')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mappingFields(mappingData.mapping, editedMapping).map((field) => {
                      const suggestion = mappingData.suggestions.find((s) => s.field === field);
                      const fieldLabel = t(lang, `import.field.${field}`);
                      const unassigned = (editedMapping[field] ?? '') === '';
                      return (
                        <tr key={field} className={legacyRowClass}>
                          <td className={legacyTdClass}>
                            <span className="font-mono font-bold">{field}</span>
                            {fieldLabel !== `import.field.${field}` && (
                              <span className="block text-xs text-muted">{fieldLabel}</span>
                            )}
                          </td>
                          <td className={legacyTdClass}>
                            <select
                              data-testid={`import-mapping-${field}`}
                              aria-label={`${t(lang, 'import.column')} ${field}`}
                              value={editedMapping[field] ?? ''}
                              disabled={busy}
                              className={`${selectClass} w-full min-w-44`}
                              onChange={(e) => {
                                setEditedMapping((prev) => ({
                                  ...prev,
                                  [field]: e.target.value,
                                }));
                              }}
                            >
                              <option value="">{t(lang, 'import.unassigned')}</option>
                              {sheetData.columns.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                            {unassigned && (
                              <span
                                data-testid={`import-mapping-unassigned-${field}`}
                                className="mt-1 block text-xs font-semibold text-warn"
                              >
                                {t(lang, 'import.unassigned')}
                              </span>
                            )}
                          </td>
                          <td className={legacyTdClass}>{suggestion?.column ?? '—'}</td>
                          <td className={legacyTdClass}>
                            {suggestion !== undefined ? (
                              <span data-testid={`import-confidence-${field}`}>
                                <StatusBadge
                                  lang={lang}
                                  kind={confidenceKind(suggestion.confidence)}
                                  label={suggestion.confidence}
                                />
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {mappingData.conflicts.length > 0 && (
                <div
                  data-testid="import-mapping-conflicts"
                  className="rounded-lg bg-warn-bg px-4 py-3 text-warn"
                  role="alert"
                >
                  <strong className="flex items-center gap-2">
                    <TriangleAlert aria-hidden="true" size={16} />
                    {t(lang, 'import.mappingConflicts')}
                  </strong>
                  <ul className="mt-1 list-inside list-disc">
                    {mappingData.conflicts.map((c, i) => (
                      <li key={`${c.field}-${String(i)}`}>
                        {c.field}
                        {c.column !== null ? ` (${c.column})` : ''}: {c.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <Button
                  variant="secondary"
                  data-testid="import-apply-mapping"
                  disabled={busy}
                  onClick={() => void onApplyMapping()}
                >
                  <Check aria-hidden="true" size={16} />
                  {t(lang, 'import.applyMapping')}
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <InfoChip
                  label={t(lang, 'import.records')}
                  value={<span data-testid="import-total-rows">{mappingData.totalRows}</span>}
                />
                <InfoChip label={t(lang, 'import.changed')} value={mappingData.changed.length} />
                <InfoChip label={t(lang, 'import.mapping')} value={mappingData.profile.name} />
              </div>
            </div>
          </Card>
          <Card
            icon={<Eye aria-hidden="true" size={18} />}
            title={t(lang, 'import.recordsPreview')}
          >
            <div className={`${legacyTableWrapClass} max-h-64`}>
              <table data-testid="import-records-preview" className={legacyTableClass}>
                <thead>
                  <tr>
                    {Object.keys(mappingData.mapping).map((field) => (
                      <th key={field} className={`${legacyThClass} font-mono normal-case`}>
                        {field}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mappingData.records.slice(0, 10).map((record, i) => (
                    <tr key={i} className={legacyRowClass}>
                      {Object.keys(mappingData.mapping).map((field) => {
                        const value = formatCell(record[field] ?? null);
                        return (
                          <td
                            key={field}
                            className={`${legacyTdClass} whitespace-nowrap ${
                              field === 'tag' || field === 'address' ? 'font-mono' : ''
                            } ${field === 'tag' ? 'font-bold' : ''}`}
                          >
                            {value === '' ? <span className="text-muted">—</span> : value}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {actionBar({
            back: {
              testId: 'import-back-3',
              onClick: () => {
                setStep(2);
              },
            },
            primary: {
              testId: 'import-next-3',
              label: nextLabel(4),
              // Chọn khóa + lý do thay vì tự áp khi Tiếp tục: Áp dụng
              // là điểm người dùng xem lại records/conflicts sau đổi
              // mapping, tự áp lặng sẽ bỏ qua điểm kiểm đó.
              disabled: mappingDirty,
              onClick: () => void goStep4(),
            },
            ...(mappingDirty
              ? {
                  notice: {
                    id: 'import-mapping-dirty-reason',
                    testId: 'import-mapping-dirty',
                    text: t(lang, 'import.mappingDirty'),
                  },
                }
              : {}),
          })}
        </>
      )}

      {step === 4 && validateData !== null && sheetData !== null && (
        <>
          <Card
            icon={<ClipboardCheck aria-hidden="true" size={18} />}
            title={t(lang, 'import.validate')}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <InfoChip
                  label={t(lang, 'import.errors')}
                  value={<span data-testid="import-stats-errors">{validateData.stats.errors}</span>}
                />
                <InfoChip
                  label={t(lang, 'import.warnings')}
                  value={
                    <span data-testid="import-stats-warnings">{validateData.stats.warnings}</span>
                  }
                />
                <InfoChip
                  label={t(lang, 'import.infos')}
                  value={<span data-testid="import-stats-infos">{validateData.stats.infos}</span>}
                />
              </div>
              <p data-testid="import-stats-by-code" className="font-mono text-sm text-muted">
                {Object.entries(validateData.stats.diagnosticsByCode)
                  .map(([code, n]) => `${code}×${String(n)}`)
                  .join(', ')}
              </p>
              <div className="flex flex-wrap gap-3">
                <label className="flex items-center gap-2 font-semibold">
                  {t(lang, 'import.filterSeverity')}
                  <select
                    data-testid="import-filter-severity"
                    value={severityFilter}
                    className={selectClass}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === 'all' || v === 'error' || v === 'warning' || v === 'info') {
                        setSeverityFilter(v);
                      }
                    }}
                  >
                    <option value="all">{t(lang, 'import.all')}</option>
                    <option value="error">error</option>
                    <option value="warning">warning</option>
                    <option value="info">info</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  {t(lang, 'import.filterCode')}
                  <select
                    data-testid="import-filter-code"
                    value={codeFilter}
                    className={selectClass}
                    onChange={(e) => {
                      setCodeFilter(e.target.value);
                    }}
                  >
                    <option value="all">{t(lang, 'import.all')}</option>
                    {codeOptions.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {filteredDiagnostics.length === 0 ? (
                <p className="flex items-center gap-2 font-semibold text-ok">
                  <CircleCheck aria-hidden="true" size={18} />
                  {t(lang, 'import.noDiagnostics')}
                </p>
              ) : (
                <div className={`${legacyTableWrapClass} max-h-64`}>
                  <table data-testid="import-diag-table" className={legacyTableClass}>
                    <thead>
                      <tr>
                        <th className={legacyThClass}>{t(lang, 'import.severity')}</th>
                        <th className={legacyThClass}>{t(lang, 'import.code')}</th>
                        <th className={legacyThClass}>{t(lang, 'import.line')}</th>
                        <th className={legacyThClass}>{t(lang, 'import.message')}</th>
                        <th className={legacyThClass}>
                          <span className="sr-only">{t(lang, 'import.quickfix')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDiagnostics.map((d) => (
                        <tr
                          key={`${d.code}-${String(d.line ?? 0)}-${d.message}`}
                          data-testid={`import-diag-${d.code}-${String(d.line ?? 0)}`}
                          onClick={() => {
                            setSelectedDiag(d);
                          }}
                          className={`cursor-pointer ${legacyRowClass} ${
                            selectedDiag === d ? 'bg-row-selected' : ''
                          }`}
                        >
                          <td className={legacyTdClass}>
                            <StatusBadge
                              lang={lang}
                              kind={
                                d.severity === 'error'
                                  ? 'error'
                                  : d.severity === 'warning'
                                    ? 'warn'
                                    : 'info'
                              }
                              label={d.severity}
                            />
                          </td>
                          <td className={`${legacyTdClass} font-mono font-semibold`}>{d.code}</td>
                          <td className={`${legacyTdClass} tabular-nums`}>{d.line ?? '—'}</td>
                          <td className={legacyTdClass}>{d.message}</td>
                          <td className={legacyTdClass}>
                            {d.code === 'IO-W002' && d.line !== undefined && (
                              <Button
                                variant="secondary"
                                size="desktop"
                                data-testid={`import-quickfix-${String(d.line)}`}
                                disabled={busy || validateData.acceptedCleanRows.includes(d.line)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onQuickfix(d.line as number);
                                }}
                              >
                                {validateData.acceptedCleanRows.includes(d.line)
                                  ? t(lang, 'import.quickfixDone')
                                  : t(lang, 'import.quickfix')}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {selectedDiag !== null && (
                <div
                  data-testid="import-source-row"
                  className="rounded-lg border border-line bg-surface-2 px-4 py-3"
                >
                  <h4 className="font-bold">{t(lang, 'import.sourceRow')}</h4>
                  <p>
                    {selectedDiag.code} · {t(lang, 'import.line')} {selectedDiag.line ?? '—'}:{' '}
                    {selectedDiag.message}
                  </p>
                  {selectedDiag.hint !== undefined && (
                    <p className="text-muted">{selectedDiag.hint}</p>
                  )}
                  {selectedLine !== null &&
                    sheetData.firstDataRow !== null &&
                    (selectedLine < sheetData.firstDataRow ||
                      selectedLine >= sheetData.firstDataRow + sheetData.preview.length) && (
                      <p>{t(lang, 'import.rowOutsidePreview')}</p>
                    )}
                </div>
              )}
              <h4 className="font-semibold">{t(lang, 'import.preview')}</h4>
              <div className={`${legacyTableWrapClass} max-h-64`}>
                <table data-testid="import-preview-step4" className={legacyTableClass}>
                  <thead>
                    <tr>
                      <th className={legacyThClass}>#</th>
                      {sheetData.columns.map((c) => (
                        <th key={c} className={legacyThClass}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheetData.preview.map((row, i) => {
                      const fileRow = (sheetData.firstDataRow ?? 0) + i;
                      return (
                        <tr
                          key={fileRow}
                          id={`import-preview-row-${String(fileRow)}`}
                          className={`${legacyRowClass} ${
                            selectedLine === fileRow ? 'bg-row-selected' : ''
                          }`}
                        >
                          <td className={`${legacyTdClass} text-muted tabular-nums`}>{fileRow}</td>
                          {row.map((cell, j) => (
                            <td key={j} className={`${legacyTdClass} whitespace-nowrap`}>
                              {formatCell(cell) === '' ? (
                                <span className="text-muted">—</span>
                              ) : (
                                formatCell(cell)
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
          {actionBar({
            back: {
              testId: 'import-back-4',
              onClick: () => {
                setStep(3);
              },
            },
            primary: {
              testId: 'import-next-4',
              label: nextLabel(5),
              onClick: () => void goStep5(),
            },
          })}
        </>
      )}

      {step === 5 && diffData !== null && (
        <>
          <Card
            icon={<GitCompareArrows aria-hidden="true" size={18} />}
            title={t(lang, 'import.diff')}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <InfoChip
                  label={t(lang, 'import.added')}
                  value={<span data-testid="import-diff-added">{diffData.added.length}</span>}
                />
                <InfoChip
                  label={t(lang, 'import.removed')}
                  value={<span data-testid="import-diff-removed">{diffData.removed.length}</span>}
                />
                <InfoChip
                  label={t(lang, 'import.changedCount')}
                  value={<span data-testid="import-diff-changed">{diffData.changed.length}</span>}
                />
                <InfoChip
                  label={t(lang, 'import.unchanged')}
                  value={
                    <span data-testid="import-diff-unchanged">{diffData.unchanged.length}</span>
                  }
                />
              </div>
              <div className={`${legacyTableWrapClass} max-h-64`}>
                <table data-testid="import-diff-table" className={legacyTableClass}>
                  <thead>
                    <tr>
                      <th className={legacyThClass}>{t(lang, 'import.added')}</th>
                      <th className={legacyThClass}>{t(lang, 'import.removed')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({
                      length: Math.max(diffData.added.length, diffData.removed.length),
                    })
                      .slice(0, 20)
                      .map((_, i) => (
                        <tr key={i} className={legacyRowClass}>
                          <td className={`${legacyTdClass} font-mono font-semibold text-ok`}>
                            {diffData.added[i] ?? ''}
                          </td>
                          <td className={`${legacyTdClass} font-mono font-semibold text-err`}>
                            {diffData.removed[i] ?? ''}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              {commitData !== null && (
                <div className="flex flex-col gap-2">
                  <p
                    data-testid="import-committed"
                    className="flex items-center gap-2 font-bold text-ok"
                  >
                    <CircleCheck aria-hidden="true" size={18} />
                    {t(lang, 'import.committed')}
                  </p>
                  <p>
                    {t(lang, 'import.filesWritten')}:{' '}
                    <span data-testid="import-files-written" className="font-mono text-sm">
                      {commitData.filesWritten.join(', ')}
                    </span>
                  </p>
                  <p
                    data-testid="import-restart-banner"
                    role="alert"
                    className="rounded-lg bg-warn-bg px-4 py-3 font-semibold text-warn"
                  >
                    {t(lang, 'import.restartBanner')}
                  </p>
                  <div>
                    <Button
                      variant="secondary"
                      data-testid="import-restart"
                      onClick={() => {
                        resetAll();
                      }}
                    >
                      {t(lang, 'import.cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
          {commitData === null &&
            actionBar({
              back: {
                testId: 'import-back-5',
                onClick: () => {
                  setStep(4);
                },
              },
              primary: {
                testId: 'import-commit',
                label: t(lang, 'import.commit'),
                onClick: () => void onCommit(),
              },
            })}
        </>
      )}
    </section>
  );
}
