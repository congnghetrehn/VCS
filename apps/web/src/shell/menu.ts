// Dựng menu trái từ module registry — @vcs/web (P6.0.4 §5.1/§3.5,
// gom 6 nhóm workflow P6.7.1 Q1=A). Thuần: lọc theo vai trò/
// capability trước khi gom (nhóm rỗng ẩn cả tiêu đề, không lộ module
// ẩn), sắp nhóm theo MODULE_GROUPS rồi order trong nhóm (libraries ở
// Thiết kế, twin ở Điều khiển), đường dẫn theo dự án hiện tại, active
// theo bất kỳ route pattern nào của module (route lồng vẫn sáng đúng
// mục), mục cần dự án mà chưa mở thì disabled kèm lý do (không link
// giả /p/current/...).

import type { Role } from '@vcs/schemas';
import {
  MODULE_GROUPS,
  type IconId,
  type MenuGroupCard,
  type ModuleGroupId,
  type ModuleRegistry,
} from '../registry/registry.js';

export interface MenuItem {
  moduleId: string;
  titleKey: string;
  icon: IconId;
  group: ModuleGroupId;
  groupTitleKey: string;
  /** null khi chưa có dự án đang mở cho module theo dự án. */
  url: string | null;
  active: boolean;
  disabledReasonKey: string | null;
}

export interface MenuGroup {
  group: ModuleGroupId;
  titleKey: string;
  items: MenuItem[];
}

/** Khớp pathname với route pattern (`:param` một segment, `*` phần còn lại). */
export function matchRoutePattern(pattern: string, pathname: string): boolean {
  const pat = pattern.split('/').filter((s) => s !== '');
  const path = pathname.split('/').filter((s) => s !== '');
  for (let i = 0; i < pat.length; i += 1) {
    const seg = pat[i];
    if (seg === '*') return true;
    if (seg === undefined || path[i] === undefined) return false;
    if (seg.startsWith(':')) continue;
    if (seg !== path[i]) return false;
  }
  return pat.length === path.length;
}

const GROUP_INDEX = new Map(MODULE_GROUPS.map((g, i) => [g.id, i]));
const GROUP_TITLE = new Map(MODULE_GROUPS.map((g) => [g.id, g.title.key]));

export function buildMenu(
  registry: ModuleRegistry,
  role: Role | null,
  capabilities: ReadonlySet<string>,
  projectId: string | null,
  pathname: string,
): MenuItem[] {
  const items = registry.menuModules(role, capabilities).map((mod) => {
    const url =
      mod.menuPath !== undefined
        ? mod.menuPath(projectId)
        : (mod.routes[0]?.path ?? null);
    // Active: pathname khớp route pattern bất kỳ của module (route
    // lồng như /p/:p/fat/sessions/:id, /projects/new, /legacy/:view)
    // hoặc đúng url menu. Pattern các module không chồng nhau nên tối
    // đa một mục active; query string không tính.
    const cleanPath = pathname.split('?')[0] ?? pathname;
    const active =
      cleanPath !== '' &&
      (cleanPath === url ||
        mod.routes.some((route) => matchRoutePattern(route.path, cleanPath)));
    return {
      moduleId: mod.id,
      titleKey: mod.title.key,
      icon: mod.icon,
      group: mod.group,
      groupTitleKey: GROUP_TITLE.get(mod.group) ?? '',
      url,
      active,
      disabledReasonKey: url === null ? 'shell.menu.noProject' : null,
      order: mod.order,
    };
  });
  items.sort(
    (a, b) =>
      (GROUP_INDEX.get(a.group) ?? 0) - (GROUP_INDEX.get(b.group) ?? 0) ||
      a.order - b.order,
  );
  return items.map((item) => ({
    moduleId: item.moduleId,
    titleKey: item.titleKey,
    icon: item.icon,
    group: item.group,
    groupTitleKey: item.groupTitleKey,
    url: item.url,
    active: item.active,
    disabledReasonKey: item.disabledReasonKey,
  }));
}

/** Thẻ nhóm dashboard: đích = module đầu tiên vào được mỗi nhóm. */
export function buildMenuGroupCards(
  registry: ModuleRegistry,
  role: Role | null,
  capabilities: ReadonlySet<string>,
  projectId: string | null,
): MenuGroupCard[] {
  return buildMenuGroups(registry, role, capabilities, projectId, '').flatMap(
    (group) => {
      const target = group.items.find((item) => item.url !== null)?.url;
      return target === undefined || target === null
        ? []
        : [{ group: group.group, titleKey: group.titleKey, targetUrl: target }];
    },
  );
}

/** Menu đã gom nhóm; nhóm không còn mục sau lọc vai thì ẩn hẳn. */
export function buildMenuGroups(
  registry: ModuleRegistry,
  role: Role | null,
  capabilities: ReadonlySet<string>,
  projectId: string | null,
  pathname: string,
): MenuGroup[] {
  const flat = buildMenu(registry, role, capabilities, projectId, pathname);
  const out: MenuGroup[] = [];
  for (const def of MODULE_GROUPS) {
    const items = flat.filter((item) => item.group === def.id);
    if (items.length > 0) out.push({ group: def.id, titleKey: def.title.key, items });
  }
  return out;
}
