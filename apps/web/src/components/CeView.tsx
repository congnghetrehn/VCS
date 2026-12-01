// C&E view (P3.8, M3 §11.2, B71): ma trận C&E đọc từ YAML đã chuẩn hoá
// + bindings.yaml + kết quả chạy gần nhất. Chưa chạy lần nào → mọi ô
// NOT_RUN (không giả PASS). Ô UNBOUND → xám + lý do + link sang
// Bindings editor (Bảng 2). Click ô → chi tiết (delay, within/notBefore
// lấy từ test đã sinh) + nút mở test trong Test Center.
// Kiosk (B77): ẩn Bindings editor + nút import/commit.

import { useCallback, useEffect, useState } from 'react';
import { CeApiError, createCeClient, type CeCellWire, type CeMatrixWire, type CeUnboundWire } from '../api/ce.js';
import { createTestClient, type RunResultWire, type TestStatus } from '../api/test.js';
import { useSimSnapshot } from '../store.js';
import { t, type Lang } from '../i18n/index.js';
import { buildCellStatus, cellStatus, countCellsByStatus, findCell } from '../ce-view.js';
import { statusTone } from '../test-center.js';
import { BindingsEditor } from './BindingsEditor.js';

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
  const [importSession, setImportSession] = useState<{ sessionId: string; causes: number; effects: number; cells: number } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [showBindings, setShowBindings] = useState(false);
  const [generateResult, setGenerateResult] = useState<{ tests: number; unbound: number } | null>(null);
  const [generateBusy, setGenerateBusy] = useState(false);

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
    results === null ? new Map<string, { status: TestStatus; testIds: string[] }>() : buildCellStatus(results.tests);
  const counts = matrix === null ? null : countCellsByStatus(matrix, statusMap, unbound);
  const selectedCell: CeCellWire | undefined =
    matrix === null || selected === null ? undefined : findCell(matrix, selected.cause, selected.effect);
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
      setImportSession({ sessionId: res.sessionId, causes: res.causes, effects: res.effects, cells: res.cells });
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
    <div className="p-4" data-testid="ce-view">
      <h2 className="text-lg font-bold">{t(lang, 'ce.title')}</h2>
      {error !== null && (
        <p className="text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      {matrix === null ? (
        <p className="text-gray-500">{t(lang, 'ce.noMatrix')}</p>
      ) : (
        <>
          {counts !== null && (
            <p data-testid="ce-summary">
              {t(lang, 'ce.summary')}: {String(counts.PASS)} PASS · {String(counts.FAIL)} FAIL ·{' '}
              {String(counts.UNBOUND)} UNBOUND · {String(counts.NOT_RUN)} NOT_RUN
            </p>
          )}
          <div>
            <button type="button" data-testid="ce-generate" disabled={generateBusy} onClick={() => { void doGenerate(); }}>
              {t(lang, 'ce.generate')}
            </button>
            {generateResult !== null && (
              <span data-testid="ce-generate-result">
                {String(generateResult.tests)} test · {String(generateResult.unbound)} unbound
              </span>
            )}
          </div>
          <table className="w-full border-collapse text-sm" data-testid="ce-matrix">
            <thead>
              <tr>
                <th className="border-b text-left">{t(lang, 'ce.cause')} \ {t(lang, 'ce.effect')}</th>
                {matrix.effects.map((e) => (
                  <th key={e.id} className="border-b text-center font-mono" title={e.description}>
                    {e.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.causes.map((cause) => (
                <tr key={cause.id}>
                  <td className="border-b font-mono" title={cause.description}>
                    {cause.id}
                  </td>
                  {matrix.effects.map((effect) => {
                    const cell = findCell(matrix, cause.id, effect.id);
                    if (cell === undefined) return <td key={effect.id} className="border-b text-center text-gray-300">—</td>;
                    const st = cellStatus(statusMap, unbound, cause.id, effect.id);
                    return (
                      <td key={effect.id} className="border-b text-center">
                        <button
                          type="button"
                          data-testid={`ce-cell-${cause.id}-${effect.id}`}
                          onClick={() => {
                            setSelected({ cause: cause.id, effect: effect.id });
                          }}
                          className={statusTone(st.status)}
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
        </>
      )}
      {selected !== null && selectedCell !== undefined && selectedStatus !== null && (
        <div data-testid="ce-cell-detail" className="border-t pt-2">
          <h3 className="font-bold">
            {selected.cause} → {selected.effect}: {selectedCell.action}
            {selectedCell.delayMs !== undefined ? ` — ${String(selectedCell.delayMs / 1000)} s` : ''}
          </h3>
          <p>
            {t(lang, 'ce.status')}: <span className={statusTone(selectedStatus.status)}>{selectedStatus.status}</span>
          </p>
          {selectedStatus.unboundReason !== undefined && (
            <p className="text-gray-600 dark:text-gray-400">
              {t(lang, 'ce.unboundReason')}: {selectedStatus.unboundReason}
            </p>
          )}
          {selectedStatus.testIds.length > 0 && (
            <p>
              {t(lang, 'ce.tests')}: {selectedStatus.testIds.join(', ')}
            </p>
          )}
          {selectedStatus.testIds.length > 0 && (
            <button
              type="button"
              data-testid="ce-open-in-test"
              onClick={() => {
                onOpenTest(selectedStatus.testIds[0] as string);
              }}
            >
              {t(lang, 'ce.openInTest')}
            </button>
          )}
          {selectedStatus.status === 'UNBOUND' && !kiosk && (
            <button
              type="button"
              data-testid="ce-open-bindings"
              onClick={() => {
                setShowBindings(true);
              }}
            >
              {t(lang, 'ce.openBindings')}
            </button>
          )}
        </div>
      )}
      {!kiosk && (
        <div className="border-t pt-2">
          <h3 className="font-bold">{t(lang, 'ce.import')}</h3>
          <input
            type="file"
            accept=".xlsx,.csv"
            data-testid="ce-import-file"
            onChange={(e) => {
              setImportFile(e.target.files?.[0] ?? null);
            }}
          />
          <button type="button" data-testid="ce-import-upload" disabled={importFile === null || importBusy} onClick={() => { void doImport(); }}>
            {t(lang, 'ce.importUpload')}
          </button>
          {importSession !== null && (
            <p>
              {t(lang, 'ce.importReady')}: {String(importSession.causes)} cause · {String(importSession.effects)}{' '}
              effect · {String(importSession.cells)} cell
              <button type="button" data-testid="ce-import-commit" disabled={importBusy} onClick={() => { void doCommit(); }}>
                {t(lang, 'ce.importCommit')}
              </button>
            </p>
          )}
        </div>
      )}
      {!kiosk && showBindings && <BindingsEditor lang={lang} />}
      {!kiosk && !showBindings && (
        <button
          type="button"
          data-testid="ce-show-bindings"
          onClick={() => {
            setShowBindings(true);
          }}
        >
          {t(lang, 'ce.openBindings')}
        </button>
      )}
    </div>
  );
}
