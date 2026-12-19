// Dialog nhập token vai trò — @vcs/web (P6.0.4, D-016): token lưu
// sessionStorage (không localStorage), localhost không token hiện
// engineer (localhost), token sai lỗi AUTH rõ + không tự hạ vai.

import { useEffect, useRef, useState } from 'react';
import { t, type Lang } from '../i18n/index.js';
import { restartShellConnection } from './shell-connection.js';
import { useShellStore } from './shell-store.js';
import { clearToken, loadToken, saveToken } from './ws-v2-client.js';

export function TokenDialog({ lang }: { lang: Lang }) {
  const open = useShellStore((s) => s.tokenDialogOpen);
  const authError = useShellStore((s) => s.authError);
  const [token, setToken] = useState('');
  const [actor, setActor] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const saved = loadToken(window.sessionStorage);
    setToken(saved.token ?? '');
    setActor(saved.actor ?? '');
    inputRef.current?.focus();
  }, [open]);

  if (!open) return null;
  const close = (): void => {
    useShellStore.getState().set({ tokenDialogOpen: false });
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="token-dialog-title"
      data-testid="token-dialog"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <div className="w-full max-w-md rounded bg-surface p-4 text-ink shadow-xl">
        <h2 id="token-dialog-title" className="text-lg font-bold">
          {t(lang, 'shell.token.title')}
        </h2>
        <p className="mt-2 text-sm">{t(lang, 'shell.token.body')}</p>
        {authError !== null && (
          <p className="mt-2 rounded bg-err-bg px-3 py-2 text-err" role="alert" data-testid="token-error">
            {t(lang, 'shell.token.error')}: {authError.code}: {authError.message}
          </p>
        )}
        <label className="mt-3 block">
          {t(lang, 'shell.token.label')}
          <input
            ref={inputRef}
            data-testid="token-input"
            type="password"
            autoComplete="off"
            className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
            }}
          />
        </label>
        <label className="mt-3 block">
          {t(lang, 'shell.token.actor')}
          <input
            data-testid="token-actor"
            type="text"
            autoComplete="off"
            className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
            value={actor}
            onChange={(e) => {
              setActor(e.target.value);
            }}
          />
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="token-submit"
            className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
            onClick={() => {
              saveToken(window.sessionStorage, token, actor);
              useShellStore.getState().set({ authError: null, tokenDialogOpen: false });
              restartShellConnection();
            }}
          >
            {t(lang, 'shell.token.submit')}
          </button>
          <button
            type="button"
            data-testid="token-clear"
            className="min-h-11 rounded border border-line px-4"
            onClick={() => {
              clearToken(window.sessionStorage);
              setToken('');
              setActor('');
              useShellStore.getState().set({ authError: null, tokenDialogOpen: false });
              restartShellConnection();
            }}
          >
            {t(lang, 'shell.token.clear')}
          </button>
          <button
            type="button"
            data-testid="token-cancel"
            className="min-h-11 rounded border border-line px-4"
            onClick={close}
          >
            {t(lang, 'shell.token.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
