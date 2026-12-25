// Ánh xạ IconId → lucide-react (P6.0.4 Q1=A: import từng icon để
// tree-shake; cấm `import * as icons from 'lucide-react'` — ép bằng
// eslint no-restricted-syntax + test grep).

import {
  Box,
  Boxes,
  CircleHelp,
  ClipboardCheck,
  Cpu,
  Database,
  FileCheck2,
  FileText,
  FolderKanban,
  GraduationCap,
  History,
  LayoutDashboard,
  Library,
  Monitor,
  Play,
  Settings,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { IconId, ModuleGroupId } from '../registry/registry.js';

export const MODULE_ICONS: Record<IconId, LucideIcon> = {
  projects: FolderKanban,
  dashboard: LayoutDashboard,
  data: Database,
  model: Boxes,
  controller: Cpu,
  run: Play,
  hmi: Monitor,
  verify: ClipboardCheck,
  audit: ShieldCheck,
  fat: FileCheck2,
  reports: FileText,
  libraries: Library,
  twin: Box,
  env: Wrench,
  settings: Settings,
  train: GraduationCap,
  legacy: History,
  help: CircleHelp,
};

/**
 * Lớp màu nhóm workflow (P6.7.1 Q1/Q2=A): tile icon menu/thẻ
 * dashboard, vạch active, eyebrow đầu màn. Chuỗi class viết nguyên
 * văn để Tailwind quét thấy; giá trị màu ở token --vcs-group-* đủ 3
 * theme, contrast icon/tile + eyebrow/surface khóa ở check-contrast.
 * Màu nhóm chỉ định hướng, không mang nghĩa trạng thái.
 */
export interface GroupClasses {
  tile: string;
  activeBar: string;
  activeBg: string;
  text: string;
}

export const GROUP_CLASSES: Record<ModuleGroupId, GroupClasses> = {
  overview: {
    tile: 'bg-group-overview-tile text-group-overview',
    activeBar: 'border-l-group-overview',
    activeBg: 'bg-group-overview-tile',
    text: 'text-group-overview',
  },
  design: {
    tile: 'bg-group-design-tile text-group-design',
    activeBar: 'border-l-group-design',
    activeBg: 'bg-group-design-tile',
    text: 'text-group-design',
  },
  control: {
    tile: 'bg-group-control-tile text-group-control',
    activeBar: 'border-l-group-control',
    activeBg: 'bg-group-control-tile',
    text: 'text-group-control',
  },
  verify: {
    tile: 'bg-group-verify-tile text-group-verify',
    activeBar: 'border-l-group-verify',
    activeBg: 'bg-group-verify-tile',
    text: 'text-group-verify',
  },
  training: {
    tile: 'bg-group-training-tile text-group-training',
    activeBar: 'border-l-group-training',
    activeBg: 'bg-group-training-tile',
    text: 'text-group-training',
  },
  system: {
    tile: 'bg-group-system-tile text-group-system',
    activeBar: 'border-l-group-system',
    activeBg: 'bg-group-system-tile',
    text: 'text-group-system',
  },
};
