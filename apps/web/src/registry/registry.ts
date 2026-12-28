// Module registry + vendor registry — @vcs/web
// (docs/specs/M6-webapp-spec.md/§3.5, P6.0.4). Khung tự dựng menu/route/
// command palette/Problems/search/inspector từ registry; module M7–M10
// đăng ký thêm mà không sửa khung. Vendor registry tương tự cho
// importer/adapter/ngôn ngữ soạn thảo — UI không hard-code Siemens.

import type { ComponentType } from 'react';
import type { Role } from '@vcs/schemas';
import type { LazyLoader } from '../router/router-core.js';

/** Chuỗi i18n tham chiếu khóa từ điển vi/en (apps/web/src/i18n). */
export interface I18nText {
  key: string;
}

export function i18nText(key: string): I18nText {
  return { key };
}

/** Id biểu tượng lucide dùng trong menu/shell (ánh xạ ở shell/icons.tsx). */
export type IconId =
  | 'projects'
  | 'dashboard'
  | 'data'
  | 'model'
  | 'controller'
  | 'run'
  | 'hmi'
  | 'verify'
  | 'audit'
  | 'fat'
  | 'reports'
  | 'libraries'
  | 'twin'
  | 'env'
  | 'settings'
  | 'train'
  | 'legacy'
  | 'help';

/**
 * Nhóm menu theo workflow virtual commissioning (P6.7.1 Q1=A, anh
 * Tiến chốt 2026-12-24): 6 nhóm cố định, module mới phải thuộc một
 * nhóm; thêm nhóm thứ bảy là quyết định tầng C (đổi taxonomy toàn
 * hệ). Màu nhóm chỉ định hướng (tile/tiêu đề/vạch active), không
 * mang nghĩa trạng thái — xem docs/skills/SKILL-ux-ui-webapp.md/§3.
 */
export type ModuleGroupId =
  | 'overview'
  | 'design'
  | 'control'
  | 'verify'
  | 'training'
  | 'system';

export interface ModuleGroupDef {
  id: ModuleGroupId;
  title: I18nText;
}

/** Thứ tự nhóm = thứ tự workflow: tổng quan → thiết kế → điều khiển
 * → kiểm chứng/nghiệm thu → huấn luyện → hệ thống. */
export const MODULE_GROUPS: readonly ModuleGroupDef[] = [
  { id: 'overview', title: i18nText('menu.group.overview') },
  { id: 'design', title: i18nText('menu.group.design') },
  { id: 'control', title: i18nText('menu.group.control') },
  { id: 'verify', title: i18nText('menu.group.verify') },
  { id: 'training', title: i18nText('menu.group.training') },
  { id: 'system', title: i18nText('menu.group.system') },
];

export interface Requires {
  roles?: readonly Role[];
  capabilities?: readonly string[];
  featureFlags?: readonly string[];
}

export interface CommandContext {
  navigate: (url: string) => void;
  /** Pattern route đã khớp, vd /p/:p/data/io. */
  routePath?: string;
  projectId: string | null;
}

export interface CommandDef {
  id: string;
  title: I18nText;
  keywords?: readonly string[];
  requires?: Requires;
  run: (ctx: CommandContext) => void;
}

/** Diagnostic tối thiểu cho Problems (khớp hình dạng WS diagnostics). */
export interface ProblemItem {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  hint?: string;
  source?: string;
  file?: string;
  line?: number;
  col?: number;
}

export interface ProblemsProvider {
  id: string;
  collect: () => readonly ProblemItem[];
}

export interface SearchHit {
  id: string;
  title: string;
  detail?: string;
  url: string;
}

export interface SearchProvider {
  id: string;
  search: (query: string, ctx: CommandContext) => readonly SearchHit[];
}

export interface InspectorDef {
  id: string;
  /** Loại thực thể panel này hiển thị (tag/equipment/test/route…). */
  entityKind: string;
  title: I18nText;
}

export interface RouteEntry {
  path: string;
  title: I18nText;
  moduleId: string;
  /** Phase sẽ triển khai màn hình thật (placeholder trung thực). */
  phase?: string;
  /** Việc tiếp theo của placeholder (khóa i18n). */
  next?: I18nText;
  /** Màn hình legacy tương ứng để dùng tạm, vd `/legacy/tags`. */
  legacyPath?: string;
  /** Từ khóa Ctrl+K ngoài moduleId/path (OQ-704: route legacy phân biệt). */
  keywords?: readonly string[];
  requires?: Requires;
  /** Component nạp lười; vắng mặt = placeholder theo phase. */
  load?: LazyLoader<{ default: ComponentType<RouteViewProps> }>;
}

/**
 * Thẻ nhóm workflow cho dashboard (P6.7.1): App tính từ registry
 * thật theo vai/dự án rồi truyền xuống view — view không import
 * modules/index (tránh vòng modules → view lười → modules).
 */
export interface MenuGroupCard {
  group: ModuleGroupId;
  titleKey: string;
  /** Module đầu tiên vào được trong nhóm (đã lọc vai/capability). */
  targetUrl: string;
}

export interface RouteViewProps {
  params: Record<string, string>;
  projectId: string | null;
  lang: 'vi' | 'en';
  navigate: (url: string) => void;
  /** Thẻ 6 nhóm workflow (chỉ dashboard dùng; vắng = không hiện). */
  menuGroupCards?: readonly MenuGroupCard[];
  /** Pattern route đã khớp, vd /p/:p/data/io. */
  routePath?: string;
}

export interface WorkspaceModule {
  id: string;
  title: I18nText;
  icon: IconId;
  /** Nhóm menu workflow (P6.7.1 Q1=A); bắt buộc, xem MODULE_GROUPS. */
  group: ModuleGroupId;
  /** Thứ tự trong nhóm (menu sắp nhóm trước, order sau). */
  order: number;
  routes: readonly Omit<RouteEntry, 'moduleId'>[];
  requires?: Requires;
  /** Hiện trong menu trái (mặc định true). */
  menu?: boolean;
  /** Đường menu theo dự án hiện tại; mặc định route đầu tiên. */
  menuPath?: (projectId: string | null) => string | null;
  commands?: readonly CommandDef[];
  problemsProviders?: readonly ProblemsProvider[];
  searchProviders?: readonly SearchProvider[];
  inspectors?: readonly InspectorDef[];
}

export type AccessResult =
  { ok: true } | { ok: false; reason: 'role' | 'capability' | 'flag' | 'pending' };

/**
 * Kiểm quyền vào module/route/command. role=null (chưa welcome) →
 * 'pending' (shell hiện trạng thái tải, không kết luận 403). Server vẫn
 * là nơi ép quyền thật; đây chỉ là ẩn menu/403 trung thực phía UI.
 */
export function canAccess(
  requires: Requires | undefined,
  role: Role | null,
  capabilities: ReadonlySet<string>,
  featureFlags: ReadonlySet<string> = new Set(),
): AccessResult {
  if (requires === undefined) return { ok: true };
  if (requires.roles !== undefined && requires.roles.length > 0) {
    if (role === null) return { ok: false, reason: 'pending' };
    if (!requires.roles.includes(role)) return { ok: false, reason: 'role' };
  }
  for (const cap of requires.capabilities ?? []) {
    if (!capabilities.has(cap)) return { ok: false, reason: 'capability' };
  }
  for (const flag of requires.featureFlags ?? []) {
    if (!featureFlags.has(flag)) return { ok: false, reason: 'flag' };
  }
  return { ok: true };
}

export class ModuleRegistry {
  readonly #modules = new Map<string, WorkspaceModule>();
  readonly #routePaths = new Map<string, string>();

  registerModule(mod: WorkspaceModule): void {
    if (this.#modules.has(mod.id)) {
      throw new Error(`registerModule: trùng id module '${mod.id}'`);
    }
    for (const route of mod.routes) {
      const owner = this.#routePaths.get(route.path);
      if (owner !== undefined) {
        throw new Error(
          `registerModule: route '${route.path}' của module '${mod.id}' trùng với module '${owner}'`,
        );
      }
    }
    for (const route of mod.routes) this.#routePaths.set(route.path, mod.id);
    this.#modules.set(mod.id, mod);
  }

  modules(): WorkspaceModule[] {
    return [...this.#modules.values()].sort((a, b) => a.order - b.order);
  }

  module(id: string): WorkspaceModule | undefined {
    return this.#modules.get(id);
  }

  routes(): RouteEntry[] {
    const out: RouteEntry[] = [];
    for (const mod of this.modules()) {
      for (const route of mod.routes) out.push({ ...route, moduleId: mod.id });
    }
    return out;
  }

  /** Module hiện menu cho vai trò (ẩn khi thiếu quyền/capability). */
  menuModules(
    role: Role | null,
    capabilities: ReadonlySet<string>,
    featureFlags: ReadonlySet<string> = new Set(),
  ): WorkspaceModule[] {
    return this.modules().filter(
      (m) => m.menu !== false && canAccess(m.requires, role, capabilities, featureFlags).ok,
    );
  }

  /** Route được vào: requires của route thắng, thiếu thì theo module. */
  routeAccess(
    route: RouteEntry,
    role: Role | null,
    capabilities: ReadonlySet<string>,
    featureFlags: ReadonlySet<string> = new Set(),
  ): AccessResult {
    const mod = this.#modules.get(route.moduleId);
    const moduleAccess = canAccess(mod?.requires, role, capabilities, featureFlags);
    if (!moduleAccess.ok) return moduleAccess;
    return canAccess(route.requires, role, capabilities, featureFlags);
  }

  commands(
    role: Role | null,
    capabilities: ReadonlySet<string>,
    featureFlags: ReadonlySet<string> = new Set(),
  ): CommandDef[] {
    const out: CommandDef[] = [];
    for (const mod of this.modules()) {
      if (!canAccess(mod.requires, role, capabilities, featureFlags).ok) continue;
      for (const cmd of mod.commands ?? []) {
        if (canAccess(cmd.requires, role, capabilities, featureFlags).ok) out.push(cmd);
      }
    }
    return out;
  }

  search(
    query: string,
    ctx: CommandContext,
    role: Role | null,
    capabilities: ReadonlySet<string>,
  ): SearchHit[] {
    const out: SearchHit[] = [];
    for (const mod of this.modules()) {
      if (!canAccess(mod.requires, role, capabilities).ok) continue;
      for (const provider of mod.searchProviders ?? []) {
        out.push(...provider.search(query, ctx));
      }
    }
    return out;
  }

  problems(): ProblemItem[] {
    const out: ProblemItem[] = [];
    for (const mod of this.modules()) {
      for (const provider of mod.problemsProviders ?? []) {
        out.push(...provider.collect());
      }
    }
    return out;
  }

  inspectorsFor(entityKind: string): InspectorDef[] {
    const out: InspectorDef[] = [];
    for (const mod of this.modules()) {
      for (const insp of mod.inspectors ?? []) {
        if (insp.entityKind === entityKind) out.push(insp);
      }
    }
    return out;
  }
}

// --- Vendor registry -----------------------------------------------------------

export interface VendorCapability {
  id: string;
  title: I18nText;
}

export interface VendorDef {
  id: string;
  title: I18nText;
  /** Importer định nghĩa (vd SimaticML/TIA export). */
  importers: readonly VendorCapability[];
  /** Adapter controller (vd PLCSIM Advanced, S7). */
  adapters: readonly VendorCapability[];
  /** Ngôn ngữ soạn thảo (vd SCL). */
  languages: readonly VendorCapability[];
}

export class VendorRegistry {
  readonly #vendors = new Map<string, VendorDef>();

  registerVendor(vendor: VendorDef): void {
    if (this.#vendors.has(vendor.id)) {
      throw new Error(`registerVendor: trùng id vendor '${vendor.id}'`);
    }
    this.#vendors.set(vendor.id, vendor);
  }

  vendors(): VendorDef[] {
    return [...this.#vendors.values()];
  }

  vendor(id: string): VendorDef | undefined {
    return this.#vendors.get(id);
  }
}
