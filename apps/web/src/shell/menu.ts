// Dựng menu trái từ module registry — @vcs/web (P6.0.4 §5.1/§3.5).
// Thuần: lọc theo vai trò/capability, đường dẫn theo dự án hiện tại,
// trạng thái active theo pathname, mục cần dự án mà chưa mở thì
// disabled kèm lý do (không link giả /p/current/...).

import type { Role } from '@vcs/schemas';
import type { IconId, ModuleRegistry } from '../registry/registry.js';

export interface MenuItem {
  moduleId: string;
  titleKey: string;
  icon: IconId;
  /** null khi chưa có dự án đang mở cho module theo dự án. */
  url: string | null;
  active: boolean;
  disabledReasonKey: string | null;
}

export function buildMenu(
  registry: ModuleRegistry,
  role: Role | null,
  capabilities: ReadonlySet<string>,
  projectId: string | null,
  pathname: string,
): MenuItem[] {
  return registry.menuModules(role, capabilities).map((mod) => {
    const url =
      mod.menuPath !== undefined
        ? mod.menuPath(projectId)
        : (mod.routes[0]?.path ?? null);
    // Active: khớp đúng url, hoặc cùng segment module trong /p/:p/<seg>/…
    const urlSeg = url?.split('/')[3];
    const pathSeg = pathname.split('/')[3];
    const active =
      url !== null &&
      (pathname === url ||
        (url.startsWith('/p/') && urlSeg !== undefined && urlSeg === pathSeg));
    return {
      moduleId: mod.id,
      titleKey: mod.title.key,
      icon: mod.icon,
      url,
      active,
      disabledReasonKey: url === null ? 'shell.menu.noProject' : null,
    };
  });
}
