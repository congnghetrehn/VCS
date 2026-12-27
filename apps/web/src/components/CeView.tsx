// C&E view (P3.8, M3 §11.2, B71): ma trận C&E đọc từ YAML đã chuẩn hoá
// + bindings.yaml + kết quả chạy gần nhất. Chưa chạy lần nào → mọi ô
// NOT_RUN (không giả PASS). Ô UNBOUND → xám + lý do + link sang
// Bindings editor (Bảng 2). Click ô → chi tiết (delay, within/notBefore
// lấy từ test đã sinh) + nút mở test trong Test Center.
// Kiosk (B77): ẩn Bindings editor + nút import/commit.

import { useCallback, useEffect, useState } from 'react';
import {
  CeApiError,
  createCeClient,
  type CeCellWire,
  type CeMatrixWire,
  type CeUnboundWire,
} from '../api/ce.js';
import { createTestClient, type RunResultWire, type TestStatus } from '../api/test.js';
import { useSimSnapshot } from '../store.js';
import { t, type Lang } from '../i18n/index.js';
import { buildCellStatus, cellStatus, countCellsByStatus, findCell } from '../ce-view.js';
import { statusTone } from '../test-center.js';
import { BindingsEditor } from './BindingsEditor.js';
import { Play, Upload } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { DensityToggle, densityCellClass, type TableDensity } from '../ui/DensityToggle.js';
import { Card, InfoChip, legacyRowClass } from '../ui/InfoChip.js';
import { StatusBadge } from '../ui/StatusBadge.js';

const ceClient = createCeClient();
const testClient = createTestClient();

export function CeView({
  lang,
  lastJobId,
  onOpenTest,
}: {
  lang: Lang;
  lastJobId: string | null;
  onOpenTest: (testId: string) => void;
}) {
  const kiosk = useSimSnapshot().kiosk;
  const [matrix, setMatrix] = useState<CeMatrixWire | null>(null);
  const [unbound, setUnbound] = useState<CeUnboundWire[]>([]);
  const [results, setResults] = useState<RunResultWire | null>(null);
  const [selected, setSelected] = useState<{ cause: string; effect: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSession, setImportSession] = useState<{
    sessionId: string;
    causes: number;
    effects: number;
    cells: number;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [showBindings, setShowBindings] = useState(false);
  const [generateResult, setGenerateResult] = useState<{ tests: number; unbound: number } | null>(
    null,
  );
  const [generateBusy, setGenerateBusy] = useState(false);
  const [density, setDensity] = useState<TableDensity>('comfortable');
  const cellPad = densityCellClass(density);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [m, u] = await Promise.all([ceClient.getMatrix(), ceClient.getUnbound()]);
      setMatrix(m.matrix);
      setUnbound(u.unbound);
    } catch (err) {
      setMatrix(null);
      setError(err instanceof CeApiError ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = lastJobId;
    if (id === null) {
      setResults(null);
      return;
    }
    let cancelled = false;
    async function loadResults(jobId: string): Promise<void> {
      try {
        const res = await testClient.getResults(jobId);
        if (!cancelled) setResults(res);
      } catch {
        if (!cancelled) setResults(null);
      }
    }
    void loadResults(id);
    return () => {
      cancelled = true;
    };
  }, [lastJobId]);

  const statusMap: Map<string, { status: TestStatus; testIds: string[] }> =
    results === null
      ? new Map<string, { status: TestStatus; testIds: string[] }>()
      : buildCellStatus(results.tests);
  const counts = matrix === null ? null : countCellsByStatus(matrix, statusMap, unbound);
  const selectedCell: CeCellWire | undefined =
    matrix === null || selected === null
      ? undefined
      : findCell(matrix, selected.cause, selected.effect);
  const selectedStatus =
    selected === null ? null : cellStatus(statusMap, unbound, selected.cause, selected.effect);

  async function doGenerate() {
    setGenerateBusy(true);
    setError(null);
    setGenerateResult(null);
    try {
      const res = await ceClient.generateCe();
      setGenerateResult({ tests: res.tests, unbound: res.unbound });
      await load();
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setGenerateBusy(false);
    }
  }

  async function doImport() {
    if (importFile === null) return;
    setImportBusy(true);
    setError(null);
    try {
      const buf = await importFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (const b of bytes) binary += String.fromCharCode(b);
      const res = await ceClient.importCe(importFile.name, btoa(binary));
      setImportSession({
        sessionId: res.sessionId,
        causes: res.causes,
        effects: res.effects,
        cells: res.cells,
      });
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setImportBusy(false);
    }
  }

  async function doCommit() {
    if (importSession === null) return;
    setImportBusy(true);
    setError(null);
    try {
      await ceClient.commitCeImport(importSession.sessionId);
      setImportSession(null);
      await load();
    } catch (err) {
      setError(err instanceof CeApiError ? err.message : String(err));
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3"
      data-testid="ce-view"
    >
      <h2 className="text-xl font-bold text-ink">{t(lang, 'ce.title')}</h2>
      {error !== null && (
        <p className="text-err" role="alert">
          {error}
        </p>
      )}
      {matrix === null ? (
        <p className="text-muted">{t(lang, 'ce.noMatrix')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {counts !== null && (
              <span data-testid="ce-summary" className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{t(lang, 'ce.summary')}:</span>
                <StatusBadge lang={lang} status="PASS" label={`${String(counts.PASS)} PASS`} />
                <StatusBadge lang={lang} status="FAIL" label={`${String(counts.FAIL)} FAIL`} />
                <StatusBadge
                  lang={lang}
                  status="UNBOUND"
                  label={`${String(counts.UNBOUND)} UNBOUND`}
                />
                <StatusBadge
                  lang={lang}
                  status="NOT_RUN"
                  label={`${String(counts.NOT_RUN)} NOT_RUN`}
                />
              </span>
            )}
            <span className="ml-auto">
              <DensityToggle lang={lang} value={density} onChange={setDensity} testIdPrefix="ce" />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              data-testid="ce-generate"
              disabled={generateBusy}
              onClick={() => {
                void doGenerate();
              }}
            >
              <Play aria-hidden="true" size={16} />
              {t(lang, 'ce.generate')}
            </Button>
            {generateResult !== null && (
              <InfoChip
                label={t(lang, 'ce.tests')}
                value={
                  <span data-testid="ce-generate-result">
                    {String(generateResult.tests)} test · {String(generateResult.unbound)} unbound
                  </span>
                }
              />
            )}
          </div>
          <div className="overflow-auto rounded-xl border border-line bg-table-bg shadow-sm">
            <table className="w-full border-collapse text-sm" data-testid="ce-matrix">
              <thead>
                <tr>
                  <th className="sticky top-0 left-0 z-20 border-b border-line bg-surface-2 px-3 py-2.5 text-left text-xs font-bold tracking-wide whitespace-nowrap text-muted uppercase">
                    {t(lang, 'ce.cause')} \ {t(lang, 'ce.effect')}
                  </th>
                  {matrix.effects.map((e) => (
                    <th
                      key={e.id}
                      className="sticky top-0 z-10 border-b border-line bg-surface-2 px-3 py-2.5 text-center font-mono font-bold whitespace-nowrap"
                      title={e.description}
                    >
                      {e.id}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.causes.map((cause) => (
                  <tr key={cause.id} className={legacyRowClass}>
                    <td
                      className={`sticky left-0 z-10 border-b border-line bg-surface-2 font-mono font-bold whitespace-nowrap ${cellPad}`}
                      title={cause.description}
                    >
                      {cause.id}
                    </td>
                    {matrix.effects.map((effect) => {
                      const cell = findCell(matrix, cause.id, effect.id);
                      if (cell === undefined)
                        return (
                          <td
                            key={effect.id}
                            className={`border-b border-line text-center text-muted ${cellPad}`}
                          >
                            —
                          </td>
                        );
                      const st = cellStatus(statusMap, unbound, cause.id, effect.id);
                      const isSelected =
                        selected?.cause === cause.id && selected.effect === effect.id;
                      return (
                        <td
                          key={effect.id}
                          className={`border-b border-line text-center ${cellPad} ${
                            isSelected ? 'bg-row-selected' : ''
                          }`}
                        >
                          <button
                            type="button"
                            data-testid={`ce-cell-${cause.id}-${effect.id}`}
                            aria-label={`${cell.symbol} — ${cause.id} → ${effect.id}: ${cell.action} — ${st.status}`}
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelected({ cause: cause.id, effect: effect.id });
                            }}
                            className={`inline-flex min-h-9 min-w-11 items-center justify-center rounded-lg px-2 text-base font-bold hover:bg-row-hover ${
                              isSelected ? 'ring-2 ring-accent' : ''
                            } ${statusTone(st.status)}`}
                            title={`${cause.id} → ${effect.id}: ${cell.action}${cell.delayMs !== undefined ? ` ${String(cell.delayMs)} ms` : ''} — ${st.status}`}
                          >
                            {cell.symbol}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {selected !== null && selectedCell !== undefined && selectedStatus !== null && (
        <div
          data-testid="ce-cell-detail"
          className="rounded-xl border border-line bg-surface p-4 shadow-sm"
        >
          <h3 className="font-bold">
            {selected.cause} → {selected.effect}: {selectedCell.action}
            {selectedCell.delayMs !== undefined
              ? ` — ${String(selectedCell.delayMs / 1000)} s`
              : ''}
          </h3>
          <p>
            {t(lang, 'ce.status')}:{' '}
            <StatusBadge lang={lang} status={selectedStatus.status} label={selectedStatus.status} />
          </p>
          {selectedStatus.unboundReason !== undefined && (
            <p className="text-muted">
              {t(lang, 'ce.unboundReason')}: {selectedStatus.unboundReason}
            </p>
          )}
          {selectedStatus.testIds.length > 0 && (
            <p>
              {t(lang, 'ce.tests')}: {selectedStatus.testIds.join(', ')}
            </p>
          )}
          {selectedStatus.testIds.length > 0 && (
            <Button
              variant="secondary"
              size="desktop"
              data-testid="ce-open-in-test"
              onClick={() => {
                onOpenTest(selectedStatus.testIds[0] as string);
              }}
            >
              {t(lang, 'ce.openInTest')}
            </Button>
          )}
          {selectedStatus.status === 'UNBOUND' && !kiosk && (
            <Button
              variant="secondary"
              size="desktop"
              data-testid="ce-open-bindings"
              onClick={() => {
                setShowBindings(true);
              }}
            >
              {t(lang, 'ce.openBindings')}
            </Button>
          )}
        </div>
      )}
      {!kiosk && (
        <Card icon={<Upload aria-hidden="true" size={18} />} title={t(lang, 'ce.import')}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept=".xlsx,.csv"
              data-testid="ce-import-file"
              aria-label={t(lang, 'ce.import')}
              className="min-h-11 rounded-lg border border-line bg-surface px-2 py-2"
              onChange={(e) => {
                setImportFile(e.target.files?.[0] ?? null);
              }}
            />
            <Button
              variant="secondary"
              data-testid="ce-import-upload"
              disabled={importFile === null || importBusy}
              onClick={() => {
                void doImport();
              }}
            >
              <Upload aria-hidden="true" size={16} />
              {t(lang, 'ce.importUpload')}
            </Button>
          </div>
          {importSession !== null && (
            <p>
              {t(lang, 'ce.importReady')}: {String(importSession.causes)} cause ·{' '}
              {String(importSession.effects)} effect · {String(importSession.cells)} cell
              <Button
                variant="primary"
                data-testid="ce-import-commit"
                disabled={importBusy}
                onClick={() => {
                  void doCommit();
                }}
              >
                {t(lang, 'ce.importCommit')}
              </Button>
            </p>
          )}
        </Card>
      )}
      {!kiosk && showBindings && <BindingsEditor lang={lang} />}
      {!kiosk && !showBindings && (
        <Button
          variant="secondary"
          size="desktop"
          data-testid="ce-show-bindings"
          onClick={() => {
            setShowBindings(true);
          }}
        >
          {t(lang, 'ce.openBindings')}
        </Button>
      )}
    </div>
  );
}
