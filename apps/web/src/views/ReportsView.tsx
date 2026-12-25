// Màn F6 `/p/:p/reports` + `/p/:p/fat/packages` — @vcs/web
// (M6 §9.11, P6.3.9 Q1–Q3): chọn loại/nguồn/mẫu/ngôn ngữ, xem
// trước sandbox không script, sinh+tải HTML/XLSX/JSON/JUnit/PDF,
// đóng gói FAT (DRAFT đóng dấu khi chưa complete), verify zip,
// lịch sử. Engineer sinh/đóng/verify; witness xem/tải/verify;
// instructor xem/tải; trainee không vào module (server ép lại).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildFatPackage,
  buildReport,
  downloadReportArtifact,
  fetchReportHistory,
  fetchReportTemplates,
  verifyFatPackageFile,
  type FatPackageDto,
  type PackageVerifyDto,
  type ReportBuildDto,
  type ReportHistoryItemDto,
  type ReportTemplatesDto,
} from '../api/reports.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Download, Eye, Package } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { Alert } from '../ui/Alert.js';
import { inputClassName } from '../ui/Field.js';

const inputCls = inputClassName;
const MAIN_STATES = ['completed', 'signed', 'closed'];

function historyArtifact(item: ReportHistoryItemDto): { id: string; filename: string } | null {
  if (typeof item.detail !== 'object' || item.detail === null) return null;
  const rec = item.detail as Record<string, unknown>;
  const id = rec['artifactId'];
  const filename = rec['filename'];
  if (typeof id !== 'string' || typeof filename !== 'string') return null;
  return { id, filename };
}

export default function ReportsView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canBuild = role === 'engineer';
  const canVerify = role === 'engineer' || role === 'witness';
  const [data, setData] = useState<ReportTemplatesDto | null>(null);
  const [history, setHistory] = useState<ReportHistoryItemDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState('fat');
  const [sourceId, setSourceId] = useState('');
  const [format, setFormat] = useState('html');
  const [language, setLanguage] = useState('bilingual');
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [built, setBuilt] = useState<ReportBuildDto | null>(null);
  const [pkg, setPkg] = useState<FatPackageDto | null>(null);
  const [draft, setDraft] = useState(false);
  const [includePdf, setIncludePdf] = useState(false);
  const [verifyResult, setVerifyResult] = useState<PackageVerifyDto | null>(null);

  const reload = useCallback(async () => {
    try {
      const [templates, hist] = await Promise.all([
        fetchReportTemplates(),
        fetchReportHistory(),
      ]);
      setData(templates);
      setHistory(hist.items);
      setLanguage(templates.template.language);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const kindDto = useMemo(
    () => data?.kinds.find((k) => k.kind === kind),
    [data, kind],
  );
  const session = useMemo(
    () => data?.sessions.find((s) => s.id === sourceId),
    [data, sourceId],
  );
  const needsSource = kindDto?.needsSource ?? 'none';
  const sourceMissing = needsSource !== 'none' && sourceId === '';
  const pdfUnavailable = data !== null && !data.pdf.available;

  function buildInput(preview: boolean) {
    return {
      kind,
      format: preview ? 'html' : format,
      ...(needsSource !== 'none' && sourceId !== '' ? { sourceId } : {}),
      language,
      ...(preview ? { preview: true } : {}),
    };
  }

  async function run(fn: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const onPreview = () =>
    run(async () => {
      const dto = await buildReport(buildInput(true));
      setPreviewHtml(dto.html ?? '');
      setNotice(
        `${dto.filename} · ${String(dto.size)} B · sha256 ${dto.sha256.slice(0, 12)}…${dto.draft ? ' · DRAFT' : ''}`,
      );
    });

  const onBuild = () =>
    run(async () => {
      const dto = await buildReport(buildInput(false));
      setBuilt(dto);
      setNotice(
        `${dto.filename} · ${String(dto.size)} B · sha256 ${dto.sha256.slice(0, 12)}…${dto.draft ? ' · DRAFT' : ''}`,
      );
      if (dto.artifactId !== undefined) {
        await downloadReportArtifact(dto.artifactId, dto.filename);
      }
      await reload();
    });

  const onPackage = () =>
    run(async () => {
      const dto = await buildFatPackage(sourceId, {
        draft,
        includePdf,
        language,
      });
      setPkg(dto);
      setNotice(
        `${dto.filename} · ${String(dto.size)} B · ${String(dto.fileCount)} ${t(lang, 'reports.files')}${dto.draft ? ' · DRAFT' : ''}`,
      );
      await downloadReportArtifact(dto.artifactId, dto.filename, true);
      await reload();
    });

  const onVerifyFile = (file: File | undefined) => {
    if (file === undefined) return;
    void run(async () => {
      const result = await verifyFatPackageFile(file);
      setVerifyResult(result);
      await reload();
    });
  };

  if (data === null && error === null) {
    return (
      <section className="p-4" data-testid="reports-loading">
        <h1 className="text-xl font-bold">{t(lang, 'reports.title')}</h1>
        <p className="text-muted">{t(lang, 'reports.loading')}</p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <p className="text-[11px] font-bold tracking-wider text-group-verify uppercase">
          {t(lang, 'menu.group.verify')}
        </p>
        <h1 className="text-xl font-bold">{t(lang, 'reports.title')}</h1>
        <p className="text-muted">{t(lang, 'reports.subtitle')}</p>
        {data !== null && (
          <p className="text-muted" data-testid="reports-template">
            {t(lang, 'reports.template')}: {data.template.source} ·{' '}
            {data.template.documentNumber} · rev {data.template.revision} ·{' '}
            {data.template.paper}
          </p>
        )}
        {data !== null && (
          <p className="text-muted" data-testid="reports-pdf-status">
            PDF:{' '}
            {data.pdf.available
              ? t(lang, 'reports.pdfAvailable')
              : t(lang, 'reports.pdfUnavailable')}
          </p>
        )}
      </header>

      {notice !== null && (
        <p data-testid="reports-notice" className="rounded border border-line px-3 py-2">
          {notice}
        </p>
      )}
      {error !== null && (
        <Alert level="error" lang={lang} testId="reports-error">
          {error}
        </Alert>
      )}

      {data !== null && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span>{t(lang, 'reports.kind')}</span>
              <select
                data-testid="reports-kind"
                className={inputCls}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setSourceId('');
                  setPreviewHtml(null);
                }}
              >
                {data.kinds.map((k) => (
                  <option key={k.kind} value={k.kind} disabled={!k.available}>
                    {t(lang, `reports.kind.${k.kind}`)}
                    {!k.available && k.phase !== undefined
                      ? ` (${t(lang, 'reports.opensAt')} ${k.phase})`
                      : ''}
                  </option>
                ))}
              </select>
            </label>

            {needsSource === 'fat-session' && (
              <label className="flex flex-col gap-1">
                <span>{t(lang, 'reports.session')}</span>
                <select
                  data-testid="reports-source"
                  className={inputCls}
                  value={sourceId}
                  onChange={(e) => {
                    setSourceId(e.target.value);
                    const s = data.sessions.find((x) => x.id === e.target.value);
                    setDraft(s !== undefined && !MAIN_STATES.includes(s.state));
                  }}
                >
                  <option value="">{t(lang, 'reports.choose')}</option>
                  {data.sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} · {s.procedureId} · {s.state}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {needsSource === 'run' && (
              <label className="flex flex-col gap-1">
                <span>{t(lang, 'reports.run')}</span>
                <select
                  data-testid="reports-source"
                  className={inputCls}
                  value={sourceId}
                  onChange={(e) => { setSourceId(e.target.value); }}
                >
                  <option value="">{t(lang, 'reports.choose')}</option>
                  {data.runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.status}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span>{t(lang, 'reports.format')}</span>
              <select
                data-testid="reports-format"
                className={inputCls}
                value={format}
                onChange={(e) => { setFormat(e.target.value); }}
              >
                {data.formats.map((f) => (
                  <option key={f} value={f} disabled={f === 'pdf' && pdfUnavailable}>
                    {f.toUpperCase()}
                    {f === 'pdf' && pdfUnavailable
                      ? ` (${t(lang, 'reports.noChromium')})`
                      : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span>{t(lang, 'reports.language')}</span>
              <select
                data-testid="reports-language"
                className={inputCls}
                value={language}
                onChange={(e) => { setLanguage(e.target.value); }}
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
                <option value="bilingual">Song ngữ / Bilingual</option>
              </select>
            </label>

            <Button
              data-testid="reports-preview-btn"
              
              disabled={busy || sourceMissing}
              onClick={() => { void onPreview(); }}
            >
              <Eye aria-hidden="true" size={16} />
              {t(lang, 'reports.preview')}
            </Button>
            <Button variant="primary"
              data-testid="reports-build-btn"
              
              disabled={busy || sourceMissing || !canBuild}
              title={canBuild ? undefined : t(lang, 'reports.engineerOnly')}
              onClick={() => { void onBuild(); }}
            >
              <Download aria-hidden="true" size={16} />
              {t(lang, 'reports.buildDownload')}
            </Button>
          </div>

          {needsSource === 'fat-session' && data.sessions.length === 0 && (
            <p data-testid="reports-empty" className="text-muted">
              {t(lang, 'reports.noSessions')}
            </p>
          )}
          {needsSource === 'run' && data.runs.length === 0 && (
            <p data-testid="reports-empty" className="text-muted">
              {t(lang, 'reports.noRuns')}
            </p>
          )}

          {previewHtml !== null && (
            <iframe
              data-testid="reports-preview-frame"
              title={t(lang, 'reports.preview')}
              sandbox=""
              srcDoc={previewHtml}
              className="h-[70vh] w-full rounded border border-line bg-paper"
            />
          )}
          {built !== null && (
            <p className="text-muted">
              {built.filename} · contentHash {built.contentHash.slice(0, 12)}…
            </p>
          )}

          <div className="rounded border border-line p-3">
            <h2 className="font-bold">{t(lang, 'reports.packageTitle')}</h2>
            <p className="text-muted">{t(lang, 'reports.packageNote')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  data-testid="reports-package-draft"
                  checked={draft}
                  onChange={(e) => { setDraft(e.target.checked); }}
                />
                <span>DRAFT</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  data-testid="reports-package-pdf"
                  checked={includePdf}
                  disabled={pdfUnavailable}
                  onChange={(e) => { setIncludePdf(e.target.checked); }}
                />
                <span>PDF</span>
              </label>
              <Button
                data-testid="reports-package-btn"
                
                disabled={busy || !canBuild || session === undefined}
                title={canBuild ? undefined : t(lang, 'reports.engineerOnly')}
                onClick={() => { void onPackage(); }}
              >
                <Package aria-hidden="true" size={16} />
                {t(lang, 'reports.packageBuild')}
              </Button>
              {pkg !== null && (
                <span className="text-muted">
                  {pkg.filename} · sha256 {pkg.sha256.slice(0, 12)}…
                </span>
              )}
            </div>
          </div>

          <div className="rounded border border-line p-3">
            <h2 className="font-bold">{t(lang, 'reports.verifyTitle')}</h2>
            <p className="text-muted">{t(lang, 'reports.verifyNote')}</p>
            <label className="mt-2 flex flex-col gap-1">
              <span>{t(lang, 'reports.verifyFile')}</span>
              <input
                type="file"
                accept=".zip,application/zip"
                data-testid="reports-verify-file"
                className={inputCls}
                disabled={busy || !canVerify}
                onChange={(e) => { onVerifyFile(e.target.files?.[0]); }}
              />
            </label>
            {!canVerify && (
              <p className="text-muted">{t(lang, 'reports.verifyRoles')}</p>
            )}
            {verifyResult !== null && (
              <div data-testid="reports-verify-result" className="mt-2">
                <p>
                  {verifyResult.ok
                    ? t(lang, 'reports.verifyOk')
                    : verifyResult.exitCode === 2
                      ? t(lang, 'reports.verifyMismatch')
                      : t(lang, 'reports.verifyCorrupt')}
                  {verifyResult.draft === true ? ' · DRAFT' : ''}
                  {verifyResult.sessionId !== undefined
                    ? ` · ${verifyResult.sessionId}`
                    : ''}
                </p>
                <ul>
                  {verifyResult.items
                    .filter((i) => i.status !== 'ok')
                    .map((i) => (
                      <li key={`${i.path}-${i.status}`}>
                        {i.status}: {i.path}
                        {i.detail !== undefined ? ` — ${i.detail}` : ''}
                      </li>
                    ))}
                </ul>
                <ul>
                  {verifyResult.diagnostics.map((d, idx) => (
                    <li key={`${d.code}-${String(idx)}`}>
                      {d.code}: {d.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded border border-line p-3">
            <h2 className="font-bold">{t(lang, 'reports.history')}</h2>
            {history.length === 0 ? (
              <p className="text-muted">{t(lang, 'reports.historyEmpty')}</p>
            ) : (
              <ul data-testid="reports-history" className="flex flex-col gap-1">
                {history.map((item, idx) => {
                  const artifact = historyArtifact(item);
                  return (
                    <li
                      key={`${item.at}-${item.action}-${String(idx)}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="text-muted">{item.at}</span>
                      <span>{item.action}</span>
                      <span className="text-muted">
                        {item.actor} ({item.role})
                      </span>
                      {artifact !== null && (
                        <Button
                          
                          onClick={() => {
                            void run(async () => {
                              await downloadReportArtifact(
                                artifact.id,
                                artifact.filename,
                                item.action === 'fat.package.built',
                              );
                            });
                          }}
                        >
                          {artifact.filename}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
