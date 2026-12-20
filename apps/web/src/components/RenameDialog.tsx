// Dialog rename dùng chung (refs view + TagManager) — @vcs/web
// (M6 §7.4, P6.1.1): validate → preview diff theo file → apply giao
// dịch → toast undo trong phiên. Server ép quyền engineer khi apply.

import { useState } from 'react';
import {
  applyRename,
  previewRename,
  undoRename,
  type RenameKind,
  type RenamePreviewResponse,
} from '../api/data.js';
import { t, type Lang } from '../i18n/index.js';

export interface RenameDialogProps {
  lang: Lang;
  kind: RenameKind;
  oldId: string;
  onClose: () => void;
  onApplied?: () => void;
}

export function RenameDialog({ lang, kind, oldId, onClose, onApplied }: RenameDialogProps) {
  const [newId, setNewId] = useState('');
  const [preview, setPreview] = useState<RenamePreviewResponse | null>(null);
  const [previewFor, setPreviewFor] = useState('');
  const [confirmIo, setConfirmIo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [undoId, setUndoId] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);

  const trimmed = newId.trim();
  const localError =
    trimmed === '' ? t(lang, 'rename.empty') : trimmed === oldId ? t(lang, 'rename.same') : null;
  const needsIoConfirm = preview?.diagnostics.some((d) => d.code === 'REF-E002') === true;
  const canApply =
    preview !== null && !preview.blocked && previewFor === `${trimmed}|${String(confirmIo)}` && !busy;

  async function doPreview(): Promise<void> {
    if (localError !== null) {
      setError(localError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const p = await previewRename({
        kind,
        oldId,
        newId: trimmed,
        ...(confirmIo ? { confirmIoSource: true } : {}),
      });
      setPreview(p);
      setPreviewFor(`${trimmed}|${String(confirmIo)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function doApply(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await applyRename({
        kind,
        oldId,
        newId: trimmed,
        ...(confirmIo ? { confirmIoSource: true } : {}),
      });
      setUndoId(result.undoId);
      onApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function doUndo(): Promise<void> {
    if (undoId === null) return;
    setBusy(true);
    setError(null);
    try {
      await undoRename(undoId);
      setUndone(true);
      setUndoId(null);
      onApplied?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t(lang, 'rename.title')} ${kind} ${oldId}`}
      data-testid="rename-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-line bg-surface p-4">
        <h2 className="text-lg font-bold">
          {t(lang, 'rename.title')} {kind}: <span className="font-mono">{oldId}</span>
        </h2>
        {undoId !== null || undone ? (
          <div data-testid="rename-toast" role="status" className="mt-3">
            <p>
              {undone
                ? t(lang, 'rename.undone')
                : `${t(lang, 'rename.done')} ${oldId} → ${trimmed}`}
            </p>
            <div className="mt-3 flex gap-2">
              {undoId !== null && (
                <button
                  type="button"
                  data-testid="rename-undo"
                  className="min-h-11 rounded border border-line px-4"
                  disabled={busy}
                  onClick={() => void doUndo()}
                >
                  {t(lang, 'rename.undo')}
                </button>
              )}
              <button
                type="button"
                data-testid="rename-close"
                className="min-h-11 rounded border border-line px-4"
                onClick={onClose}
              >
                {t(lang, 'rename.close')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="mt-3 block">
              {t(lang, 'rename.newId')}
              <input
                data-testid="rename-new-id"
                className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2 font-mono"
                value={newId}
                onChange={(e) => {
                  setNewId(e.target.value);
                  setPreview(null);
                }}
              />
            </label>
            {error !== null && (
              <p role="alert" data-testid="rename-error" className="mt-2 text-red-600">
                {error}
              </p>
            )}
            {preview !== null && (
              <div data-testid="rename-preview" className="mt-3">
                <p>
                  {String(preview.files.length)} {t(lang, 'rename.files')},{' '}
                  {String(preview.referenceCount)} {t(lang, 'rename.refs')}
                  {preview.blocked ? ` — ${t(lang, 'rename.blocked')}` : ''}
                </p>
                {preview.diagnostics.length > 0 && (
                  <ul data-testid="rename-diagnostics" className="mt-2 space-y-1">
                    {preview.diagnostics.map((d, i) => (
                      <li key={`${d.code}-${String(i)}`}>
                        <strong>{d.code}</strong> {d.message}
                        {d.hint !== undefined ? ` — ${d.hint}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
                {needsIoConfirm && (
                  <label className="mt-2 flex items-start gap-2">
                    <input
                      type="checkbox"
                      data-testid="rename-confirm-io"
                      checked={confirmIo}
                      onChange={(e) => {
                        setConfirmIo(e.target.checked);
                        setPreview(null);
                      }}
                    />
                    {t(lang, 'rename.confirmIo')}
                  </label>
                )}
                {preview.files.map((f) => (
                  <div key={f.file} className="mt-2">
                    <h3 className="font-mono text-sm font-semibold">{f.file}</h3>
                    <pre
                      data-testid={`rename-diff-${f.file}`}
                      className="overflow-x-auto rounded bg-surface-3 p-2 text-xs"
                    >
                      {f.diff}
                    </pre>
                  </div>
                ))}
                {preview.fileRenames.map((r) => (
                  <p key={r.from} className="font-mono text-sm">
                    {r.from} → {r.to}
                  </p>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="rename-preview-btn"
                className="min-h-11 rounded border border-line px-4"
                disabled={busy}
                onClick={() => void doPreview()}
              >
                {t(lang, 'rename.preview')}
              </button>
              <button
                type="button"
                data-testid="rename-apply"
                className="min-h-11 rounded border border-line px-4 font-semibold"
                disabled={!canApply}
                onClick={() => void doApply()}
              >
                {t(lang, 'rename.apply')}
              </button>
              <button
                type="button"
                data-testid="rename-cancel"
                className="min-h-11 rounded border border-line px-4"
                onClick={onClose}
              >
                {t(lang, 'rename.cancel')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
