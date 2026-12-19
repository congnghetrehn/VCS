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
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { IconId } from '../registry/registry.js';

export const MODULE_ICONS: Record<IconId, LucideIcon> = {
  projects: FolderKanban,
  dashboard: LayoutDashboard,
  data: Database,
  model: Boxes,
  controller: Cpu,
  run: Play,
  hmi: Monitor,
  verify: ClipboardCheck,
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
