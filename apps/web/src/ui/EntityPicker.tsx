// EntityPicker tối thiểu — @vcs/web (P6.0.4 §5.2): chọn thực thể
// (tag/thiết bị/test…) bằng combobox bàn phím ↑/↓/Enter/Esc.

import { useMemo, useState } from 'react';
import { t, type Lang } from '../i18n/index.js';

export interface EntityOption {
  id: string;
  label: string;
  detail?: string;
}

/** Lọc option theo nhãn/id, tối đa limit kết quả. */
export function filterOptions(
  options: readonly EntityOption[],
  query: string,
  limit = 50,
): EntityOption[] {
  const q = query.trim().toLowerCase();
  const matched =
    q === ''
      ? [...options]
      : options.filter(
          (o) =>
            o.label.toLowerCase().includes(q) || o.id.toLowerCase().includes(q),
        );
  return matched.slice(0, limit);
}

export interface EntityPickerProps {
  options: readonly EntityOption[];
  lang: Lang;
  label: string;
  value?: string;
  onPick: (option: EntityOption) => void;
}

export function EntityPicker(props: EntityPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const shown = useMemo(
    () => filterOptions(props.options, query),
    [props.options, query],
  );

  const pick = (option: EntityOption): void => {
    props.onPick(option);
    setQuery(option.label);
    setOpen(false);
  };

  return (
    <div className="relative" data-testid="entity-picker">
      <label className="block">
        {props.label}
        <input
          data-testid="entity-picker-input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="entity-picker-list"
          aria-activedescendant={
            open && shown[highlight] !== undefined
              ? `entity-option-${shown[highlight].id}`
              : undefined
          }
          className="mt-1 min-h-11 w-full rounded border border-line bg-surface px-2"
          placeholder={t(props.lang, 'ui.picker.placeholder')}
          value={query}
          onFocus={() => {
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setHighlight((h) => Math.min(h + 1, Math.max(0, shown.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter') {
              const option = shown[highlight];
              if (open && option !== undefined) {
                e.preventDefault();
                pick(option);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
      </label>
      {open && (
        <ul
          id="entity-picker-list"
          role="listbox"
          data-testid="entity-picker-list"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded border border-line bg-surface shadow-xl"
        >
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-muted">{t(props.lang, 'ui.picker.empty')}</li>
          ) : (
            shown.map((option, i) => (
              <li
                key={option.id}
                id={`entity-option-${option.id}`}
                role="option"
                aria-selected={i === highlight}
                data-testid="entity-option"
                className={`flex min-h-11 cursor-pointer items-center gap-2 px-3 ${
                  i === highlight ? 'bg-surface-3' : ''
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
              >
                <span className="font-semibold">{option.label}</span>
                {option.detail !== undefined && (
                  <span className="text-muted">{option.detail}</span>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
