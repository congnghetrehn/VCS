// Nội dung Help en khai báo có cấu trúc — @vcs/web (P6.7.0).
// Nạp lười qua content.ts; không chôn chuỗi dài trong component.
import type { HelpContent } from './help-core.js';

export const HELP_CONTENT_EN: HelpContent = {
  "shell": {
    "title": "Application shell, themes and roles",
    "purpose": "The frame around every screen: module menu, simulation bar, Problems/Events/Jobs dock, light/dark/HMI-calm themes, language and role.",
    "when": "Throughout work; switch themes between office (light/dark) and control room (ISA-101 HMI-calm).",
    "steps": [
      "Pick a module in the left menu; detail screens open in the main area.",
      "Change theme/language in the top bar; the choice is remembered on this machine.",
      "Check the bottom dock for Problems, Events and background Jobs.",
      "Press Help or the ? key for help on the current screen."
    ],
    "statuses": [
      "Colour is never the only signal: every status carries an icon and text.",
      "HMI-calm: neutral background, normal states grey; strong colour only for abnormal states.",
      "The role badge shows current permissions; locked buttons state why."
    ],
    "errors": [
      "AUTH-E001: not authenticated or invalid role token — sign in again with a role token.",
      "AUTH-E002: current role lacks permission — switch role or ask an engineer.",
      "JOB-E001: background job failed — open the Jobs dock for the diagnostic code and log."
    ],
    "limits": [
      "This is the web UI served by the VCS server; no Electron desktop shell yet (packaging spike in M6.7).",
      "Role tokens are stored server-side as hashes; the browser keeps no password."
    ]
  },
  "shortcuts": {
    "title": "Keyboard shortcuts and command palette",
    "purpose": "Fast keyboard operation: command palette, help and module navigation without the mouse.",
    "when": "During long desktop sessions; on tablet use touch targets (minimum 44px).",
    "steps": [
      "Ctrl+K (or Cmd+K): open the command palette, type a screen/topic, press Enter.",
      "? key: open the Help panel for the current screen.",
      "Esc: close panel/dialog and return focus to the opener.",
      "Tab/Shift+Tab: move focus; the focus ring is always visible."
    ],
    "statuses": [
      "Keyboard focus has a clear outline in every theme.",
      "Motion is reduced when the OS prefers-reduced-motion setting is on."
    ],
    "errors": [
      "The ? key does not open help while typing in an input — use the Help button in the top bar."
    ],
    "limits": [
      "Shortcuts do not work inside embedded legacy screens."
    ]
  },
  "help": {
    "title": "Help and search",
    "purpose": "Find guidance by keyword, module or diagnostic code; each topic covers purpose, steps, status meanings, common errors and limits.",
    "when": "When a diagnostic code or status is unclear, or first using a screen.",
    "steps": [
      "Press Help or ? to see the current screen topic without losing context.",
      "Type keywords (with or without diacritics) or a code such as FAT-E001.",
      "Open the full Help page to browse all topics by module.",
      "From an error notice with a code, follow its help link to the right topic."
    ],
    "statuses": [
      "Results rank by match strength: diagnostic codes and titles weigh more than body text."
    ],
    "errors": [
      "No topic found: try a shorter keyword or the equivalent English term."
    ],
    "limits": [
      "Help content is static documentation shipped with the install and works offline; no guided tour/video yet (P6.7.3)."
    ]
  },
  "projects": {
    "title": "Workspace and projects",
    "purpose": "Open, create and switch projects in the workspace; each project is a definition folder on disk, run results live in the database and evidence packages.",
    "when": "At the start of a session, or when starting a new commissioning project.",
    "steps": [
      "Pick a project from the list to open its dashboard.",
      "Create a project with the wizard: name, starter template, confirm.",
      "Check the dirty state before switching projects."
    ],
    "statuses": [
      "Dirty: definitions changed versus the locked baseline — icon plus text, not colour alone.",
      "Locked: baseline/FAT is locked and cannot be edited directly."
    ],
    "errors": [
      "PJ-E001: invalid project — see the diagnostic detail in the notice.",
      "WA-E001: invalid workspace — check workspace.yaml."
    ],
    "limits": [
      "Simultaneous multi-user editing of one project is not supported yet."
    ]
  },
  "dashboard": {
    "title": "Project dashboard",
    "purpose": "One-project overview: data, verification and FAT status plus pending work, so the next step is obvious.",
    "when": "After opening a project and before each FAT/commissioning session.",
    "steps": [
      "Read the per-module status cards.",
      "Click a card to open the matching detail screen.",
      "Check pending work and recent problems in the Problems dock."
    ],
    "statuses": [
      "Passed/Failed/Blocked carry icon plus text; Blocked means a prerequisite is missing, not a program error."
    ],
    "errors": [
      "An empty card means no run data yet — run verification or create a FAT session first."
    ],
    "limits": [
      "Figures are a snapshot from the database at load time; reload to refresh."
    ]
  }
};
