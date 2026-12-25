// Sim bar toàn cục shell — @vcs/web (P6.0.4 §5.1): dùng lại SimBar
// (một nguồn sự thật sim state theo route; legacy WS v1, shell WS v2),
// khóa điều khiển khi vai không có controlSim (server vẫn ép quyền),
// mất kết nối hiện stale rõ, không hiện giá trị như tươi.

import { can } from '@vcs/schemas';
import { SimBar } from '../components/SimBar.js';
import { t, type Lang } from '../i18n/index.js';
import { shellSimCommand } from './shell-connection.js';
import { useShellStore } from './shell-store.js';

export function GlobalSimBar({ lang }: { lang: Lang }) {
  const role = useShellStore((s) => s.role);
  const connection = useShellStore((s) => s.connection);
  const canControl = role !== null && can(role, 'controlSim');
  const stale = connection !== 'connected';
  return (
    <div data-testid="shell-simbar" className={stale ? 'opacity-70' : undefined}>
      <fieldset disabled={!canControl} className="m-0 border-0 p-0">
        <legend className="sr-only">{t(lang, 'shell.simbar.label')}</legend>
        <SimBar
          lang={lang}
          onCommand={(cmd) => {
            void shellSimCommand('sim.command', { action: cmd });
          }}
          onTimeScale={(value) => {
            void shellSimCommand('sim.timeScale', { value });
          }}
        />
      </fieldset>
      {role !== null && !canControl && (
        <p className="px-4 py-1 text-sm text-muted" data-testid="simbar-no-control">
          {t(lang, 'shell.simbar.noControl')}
        </p>
      )}
      {stale && (
        <p className="px-4 py-1 text-sm font-semibold" role="status" data-testid="simbar-stale">
          {t(lang, 'shell.status.stale')}
        </p>
      )}
    </div>
  );
}
