// Thanh bố cục Watch/Scope — @vcs/web (P6.2.3 Q3): chọn/tạo/đổi
// tên/xóa bố cục + lưu tường minh etag; chỉ engineer lưu (§3.4).

import { useState } from 'react';
import { t, type Lang } from '../i18n/index.js';
import type { RunLayoutsState } from './use-run-layouts.js';

export function RunLayoutBar({
  lang,
  layouts,
  canSave,
}: {
  lang: Lang;
  layouts: RunLayoutsState;
  canSave: boolean;
}) {
  const [newName, setNewName] = useState('');
  const options =
    layouts.file.layouts.length > 0
      ? layouts.file.layouts
      : [layouts.activeLayout];
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2" data-testid="run-layout-bar">
      <label className="flex flex-col gap-1 text-sm">
        {t(lang, 'run.layout.select')}
        <select
          className="min-h-11 rounded border border-line bg-surface px-2"
          value={layouts.activeLayout.id}
          data-testid="layout-select"
          onChange={(e) => { layouts.setActiveLayout(e.target.value); }}
        >
          {options.map((layout) => (
            <option key={layout.id} value={layout.id}>{layout.name}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t(lang, 'run.layout.rename')}
        <input
          className="min-h-11 rounded border border-line bg-surface px-2"
          value={layouts.activeLayout.name}
          data-testid="layout-name"
          onChange={(e) => { layouts.renameActiveLayout(e.target.value); }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t(lang, 'run.layout.newName')}
        <input
          className="min-h-11 rounded border border-line bg-surface px-2"
          value={newName}
          data-testid="layout-new-name"
          onChange={(e) => { setNewName(e.target.value); }}
        />
      </label>
      <button
        type="button"
        className="min-h-11 rounded border border-line px-3 disabled:opacity-50"
        disabled={newName.trim() === ''}
        data-testid="layout-new"
        onClick={() => {
          layouts.addLayout(newName.trim());
          setNewName('');
        }}
      >
        {t(lang, 'run.layout.new')}
      </button>
      <button
        type="button"
        className="min-h-11 rounded border border-line px-3"
        data-testid="layout-delete"
        onClick={() => {
          if (window.confirm(t(lang, 'run.layout.deleteConfirm'))) {
            layouts.deleteActiveLayout();
          }
        }}
      >
        {t(lang, 'run.layout.delete')}
      </button>
      <button
        type="button"
        className="min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink disabled:opacity-50"
        disabled={!canSave || layouts.saving}
        data-testid="layout-save"
        onClick={() => { void layouts.save(); }}
      >
        {layouts.saving ? t(lang, 'run.layout.saving') : t(lang, 'run.layout.save')}
      </button>
      <button
        type="button"
        className="min-h-11 rounded border border-line px-3"
        data-testid="layout-reload"
        onClick={() => { void layouts.reload(); }}
      >
        {t(lang, 'run.layout.reload')}
      </button>
      <span className="text-sm text-muted" data-testid="layout-dirty">
        {layouts.dirty ? t(lang, 'run.layout.dirty') : t(lang, 'run.layout.saved')}
      </span>
      {!canSave && (
        <span className="text-sm text-muted">{t(lang, 'run.layout.noSaveRole')}</span>
      )}
      {layouts.reason !== undefined && (
        <span className="text-sm text-muted">{layouts.reason}</span>
      )}
    </div>
  );
}
