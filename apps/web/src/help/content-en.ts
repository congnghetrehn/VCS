// Nội dung Help en khai báo có cấu trúc — @vcs/web (P6.7.0).
// Nạp lười qua content.ts; không chôn chuỗi dài trong component.
// Ba lớp: overview/workflow/contextual (bổ sung anh Tiến 16:40 22/12).
import type { HelpContent } from './help-core.js';

export const HELP_CONTENT_EN: HelpContent = {
  "shell": {
    "title": "Application shell, themes and roles",
    "purpose": "The frame around every screen: a six-group workflow menu (Overview → Design & data → Control & simulation → Verification & acceptance → Training → System), simulation bar, Problems/Events/Jobs dock, light/dark/HMI-calm themes, language and role.",
    "when": "Throughout work; switch themes between office (light/dark) and control room (ISA-101 HMI-calm).",
    "steps": [
      "Pick a module in the left menu by workflow group: Libraries sits under Design & data, 3D Twin under Control & simulation; detail screens open in the main area and the open item is highlighted with a group-colour bar. Groups with no module your role can open are hidden entirely. On tablet/narrow viewports the menu collapses into a drawer: open it with the menu button, close via the dimmed area or Esc.",
      "Change theme/language in the top bar; the choice is remembered on this machine.",
      "Check the bottom dock for Problems, Events and background Jobs. The Event log records real events only: the per-second comms gateway status heartbeat is not logged — only actual gateway/endpoint state transitions get a line (e.g. comms mb1: running → stopped); consecutive duplicates collapse into one ×N line and the tab badge counts collapsed lines.",
      "In the Problems dock, Go to source jumps to the screen owning the diagnostic file (with file/line context); items with no target screen have no such button.",
      "Press Help or the ? key for help on the current screen."
    ],
    "statuses": [
      "Group colour on menu icon tiles, the small eyebrow heading on screens and dashboard group cards is workflow orientation only — never a status or alarm. Colour is never the only signal: every status carries an icon and text; red/yellow are reserved for real alarms/abnormal states.",
      "HMI-calm: neutral background, normal states grey; strong colour only for abnormal states.",
      "The role badge shows current permissions; locked buttons state why."
    ],
    "errors": [
      "AUTH-E001: not authenticated or invalid role token — sign in again with a role token.",
      "AUTH-E002: current role lacks permission — switch role or ask an engineer.",
      "JOB-E001: background job failed — open the Jobs dock for the diagnostic code and log."
    ],
    "limits": [
      "This is the web UI served by the VCS server; no Electron desktop shell yet (packaging spike deferred under waiver OQ-690, awaiting a decision).",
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
      "Help content is static documentation shipped with the install and works offline; no in-app guided tour/video yet — the self-study path is the Tutorial/offline training kit (Tutorial topic)."
    ]
  },
  "tutorial": {
    "title": "Hands-on tutorial and the offline training kit",
    "purpose": "A self-study route through the full virtual-commissioning workflow on the crusher-sequence sample: 22 chapters (0–21) plus appendices A–G, one action per step with exact UI labels, real screenshots, verified expected numbers, checkpoints and exercise answers. The tutorial ships with the offline training kit (webapp + tutorial Markdown/PDF + sample projects + training-data); it is not embedded in this webapp.",
    "when": "First time using VCS, preparing a training session, or checking which chapter covers a screen/feature before opening the PDF.",
    "steps": [
      "Fast track for newcomers: chapter 0 (VCS and workflow) → 1 (install/run/open crusher) → 3 (data/IO import) → 8 (run simulation) → 12 (read the C&E matrix) → 13 (generate/author tests) → 16–18 (FAT preparation, FAT session, FAT package + verify without a database).",
      "Chapter map: 2 project/baseline, 4 equipment/topology/process/packs, 5 consistency/traceability, 6 controller/comms, 7 rung archive intake, 9 scope/trend, 10 fault injection/alarms, 11 HMI, 14 advanced verification (equivalence/mutation/coverage), 15 full-workflow capstone, 19 read-only 3D twin, 20 instructor/trainee training, 21 operations/administration.",
      "Reference appendices: A coverage matrix (which chapter owns every route/Help topic/CLI command, waivers with reasons), B diagnostic codes by group, C glossary/shortcuts, D real-project checklist, E CLI reference, F answers + expected numbers, G changelog + version compatibility and the tutorial-update rule after each Gx gate.",
      "Open the material: in the training kit read tutorial/vcs-tutorial.pdf (official print build, chapter anchors) or tutorial/README.md (same-source Markdown); exercise files live in training-data/ by chapter, declared in tutorial/training-data.md. In the source repo the same content is under docs/tutorial/.",
      "Run the exercises: extract the kit to a local path without spaces, double-click chay-crusher.bat (port 4170), then follow chapter 1; whenever a chapter says open/import a file, use that chapter's training-data/ file instead of inventing data. Kit CLI: open Command Prompt in the kit folder and run vcs <command> via the vcs.bat shim (e.g. vcs version); the empty chapter-2 workspace runs chay-workspace.bat (workspace/ folder inside the kit)."
    ],
    "statuses": [
      "Expected numbers match app 0.1.0 at the frozen commit recorded in appendix G; on another build, check appendix G + the coverage matrix before concluding the tutorial is wrong.",
      "A passed checkpoint means your machine matches the learning route; if a checkpoint fails, stop at the chapter's If-it-does-not-look-like-the-picture section instead of continuing in a wrong state."
    ],
    "errors": [
      "No tutorial/ or training-data/ folder: you have the old webapp-only kit, not the training kit — use the full training kit or read docs/tutorial/ in the repo.",
      "Problems/cell counts differ from the tutorial: check the open project is a clean crusher-sequence copy and the app build matches the frozen commit in appendix G; an edited/imported/session-bearing copy legitimately changes the numbers.",
      "Exercise files do not match the manifest: compare the kit MANIFEST.yaml (version/commit/SHA256 per section) — a partial extract or a mix with an old kit means re-extracting into an empty folder."
    ],
    "limits": [
      "The webapp does not serve tutorial Markdown/PDF directly: this Help topic is the map plus the path to the kit/repo material and works offline; chapter deep links are anchors inside the kit PDF/Markdown.",
      "Exercise data is synthetic/sample data, not customer data or vendor manuals; the internal simulation is not a real PLC and training/practice is not FAT evidence or an official certificate — evidence limits are stated in place per chapter (self-confirming witness, lite signing without PKI, read-only twin).",
      "Vietnamese is the reference tutorial language; the English tutorial is not translated yet and awaits a separate brief (G6.9/M6 signed)."
    ]
  },
  "projects": {
    "title": "Workspace and projects",
    "purpose": "Open, create and switch projects in the workspace; each project is a definition folder on disk, run results live in the database and evidence packages.",
    "when": "At the start of a session, or when starting a new commissioning project.",
    "steps": [
      "Pick a project from the list to open its dashboard.",
      "Create a project with the wizard: name, starter template, confirm.",
      "Check the dirty state before switching projects.",
      "Export zip: when the job is done, the dialog shows the file name, size, file count, zip SHA-256 and manifest SHA-256 to verify after download."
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
    "purpose": "One-project overview: data, verification and FAT status, pending work and six workflow-group cards, so the next step is obvious.",
    "when": "After opening a project and before each FAT/commissioning session.",
    "steps": [
      "Read the per-module status cards.",
      "Click a workflow-group card (Overview, Design & data, Control & simulation, Verification & acceptance, Training, System) to jump to the first module of that group your role can open; card colour is group orientation, not a status.",
      "Click a status card to open the matching detail screen.",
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
  },
  "data-sources": {
    "title": "Data sources and import",
    "purpose": "Declare and import IO lists, tag lists and equipment tables from Excel/CSV/TIA export.",
    "when": "On new data or signal list updates.",
    "steps": [
      "Pick source type, download template if needed.",
      "Upload file, review staging and column mapping.",
      "Confirm import; read per-row diagnostics.",
      "Run consistency checks."
    ],
    "statuses": [
      "Row errors show code and position; partial import never silently drops rows."
    ],
    "errors": [
      "SRC-E001/IO-E001: file/column format wrong — fix source and re-import."
    ],
    "limits": [
      "SCADA import has no real sample; verify column mapping carefully."
    ]
  },
  "data-consistency": {
    "title": "Data consistency checks",
    "purpose": "Cross-check sources: missing/extra tags, duplicate addresses, type mismatch, equipment mismatch.",
    "when": "After each import and before test generation/FAT.",
    "steps": [
      "Run consistency check.",
      "Filter by error/warning.",
      "Open each mismatch, fix at source.",
      "Rerun until errors are gone."
    ],
    "statuses": [
      "Errors block later steps; warnings need review."
    ],
    "errors": [
      "CON-E001: source structure mismatch.",
      "CON-W001: consistency warning to record or fix before FAT."
    ],
    "limits": [
      "Consistency does not prove field correctness; loop check still required."
    ]
  },
  "data-topology": {
    "title": "Equipment topology",
    "purpose": "Equipment diagram with material/signal/interlock links for structure review.",
    "when": "Design review or impact tracing.",
    "steps": [
      "Select equipment on the diagram.",
      "Inspect in/out links and interlocks.",
      "Filter by area/type."
    ],
    "statuses": [
      "Edge kinds differ by colour plus label; interlock red means safety."
    ],
    "errors": [
      "TOP-E001: invalid topology link."
    ],
    "limits": [
      "Diagram is declared data, not the official P&ID."
    ]
  },
  "data-design-review": {
    "title": "Design review",
    "purpose": "Rule-generated design findings to resolve before FAT.",
    "when": "After consistency checks, in design review meetings.",
    "steps": [
      "Open findings by severity.",
      "Assign fix, accept with reason, or defer.",
      "Rerun review to confirm closure."
    ],
    "statuses": [
      "Open/handled findings with text; acceptance needs a reason."
    ],
    "errors": [
      "DR-001: C&E cause without effect."
    ],
    "limits": [
      "Rules do not cover every company standard yet."
    ]
  },
  "data-refs": {
    "title": "References and traceability",
    "purpose": "See where an object is referenced for safe rename/delete.",
    "when": "Before renaming tags/equipment or deleting definitions.",
    "steps": [
      "Find the object.",
      "Review all references.",
      "Rename via the rename function for consistent updates.",
      "Jumping here from Problems (comms/ files) pre-filters entities of the source file with a context banner; Show all entities clears the filter."
    ],
    "statuses": [
      "Broken references show error level with position."
    ],
    "errors": [
      "REF-E001: reference to a missing object."
    ],
    "limits": [
      "References inside external PLC programs are not traceable."
    ]
  },
  "data-legacy": {
    "title": "Legacy IO and C&E screens",
    "purpose": "Legacy IO list and Cause & Effect matrix while the new data module completes.",
    "when": "Viewing/editing C&E the old way or comparing data.",
    "steps": [
      "Open the legacy screen from the data menu.",
      "Check the matrix and export if needed.",
      "Prefer the new Data sources import."
    ],
    "statuses": [
      "Legacy banner marks transitional screens."
    ],
    "errors": [
      "CE-E001: duplicate cause id."
    ],
    "limits": [
      "Legacy screens will be replaced; no new features there."
    ]
  },
  "model-equipment": {
    "title": "Equipment models",
    "purpose": "Declare equipment models (motor, valve…) for simulation and test generation.",
    "when": "Project setup or new equipment types.",
    "steps": [
      "Pick equipment type from library.",
      "Set parameters and bind tags.",
      "Check model state while running."
    ],
    "statuses": [
      "Out-of-range parameters warn with values."
    ],
    "errors": [
      "Missing tag binding shows UNBOUND; nothing is guessed."
    ],
    "limits": [
      "Full process models live in Process — Process Kit + Equipment DSL/Model Studio under Model; this screen is basic equipment modelling."
    ]
  },
  "controller-setup": {
    "title": "Controller setup",
    "purpose": "Declare PLC/PLCSIM adapters, import programs, check bridge connection.",
    "when": "Connecting VCS to PLCSIM/TIA or changing instance.",
    "steps": [
      "Pick adapter and API version.",
      "Import program/TIA export.",
      "Check connection and tag list.",
      "Trial-run in Run overview."
    ],
    "statuses": [
      "Connection result with BRG code and fix hint."
    ],
    "errors": [
      "BRG-E020: PLCSIM API incompatible.",
      "BRG-E022: missing Windows PlcSimUsers/TIA Openness rights."
    ],
    "limits": [
      "Rig pin: TIA V21.0 base + PLCSIM Advanced V8.0 Update 1."
    ]
  },
  "run-overview": {
    "title": "Run overview",
    "purpose": "Start/stop/pause simulation, pick controller, see overall state.",
    "when": "Every logic-check or demo session.",
    "steps": [
      "Pick controller (SoftPlc/PLCSIM).",
      "Press Run; watch simulation time.",
      "Pause/single-step when debugging.",
      "Stop and save recording if evidence is needed."
    ],
    "statuses": [
      "Running green with icon; Paused amber with icon."
    ],
    "errors": [
      "RUN-E001: cannot start — see diagnostic."
    ],
    "limits": [
      "SoftPlc simulates logic; it does not replace real PLC proof."
    ]
  },
  "run-watch": {
    "title": "Tag watch and forcing",
    "purpose": "Watch live tag values and write/force values to check logic.",
    "when": "Debugging logic or preparing test conditions.",
    "steps": [
      "Add tags to the watch table.",
      "Read values and signal quality.",
      "Write values; force to hold fixed.",
      "Remove forces afterwards."
    ],
    "statuses": [
      "Forced values are labelled; stale tags warn."
    ],
    "errors": [
      "RUN-E002: tag write failed — check type and permission."
    ],
    "limits": [
      "Forcing real PLCSIM affects the running instance; agree beforehand."
    ]
  },
  "run-scope": {
    "title": "Scope charts",
    "purpose": "Record and view signal charts with triggers and measuring cursors.",
    "when": "Analysing response, oscillation or start sequences.",
    "steps": [
      "Pick signals and scales.",
      "Set trigger if needed.",
      "Run simulation; measure with cursors A/B.",
      "Export chart data for reports."
    ],
    "statuses": [
      "Series colours are distinct; alarm red is not used for normal data."
    ],
    "errors": [
      "No data: check simulation is running and signals selected."
    ],
    "limits": [
      "20k-point chart performance proven on real machine; larger projects need re-measure."
    ]
  },
  "run-faults": {
    "title": "Fault injection",
    "purpose": "Inject sensor/equipment faults to check protection and alarms.",
    "when": "Verifying interlocks and fault handling.",
    "steps": [
      "Pick injection point and fault type.",
      "Activate during run.",
      "Observe alarms/interlocks in Events and Watch.",
      "Clear fault and confirm recovery."
    ],
    "statuses": [
      "Active injected faults are labelled red with text."
    ],
    "errors": [
      "Cannot inject: point has no equipment model bound."
    ],
    "limits": [
      "Fault injection on a real rig needs the plant safety procedure."
    ]
  },
  "run-events": {
    "title": "Events and alarms",
    "purpose": "Event/alarm journal in simulation time for traceability.",
    "when": "After each run or when alarms appear.",
    "steps": [
      "Filter by level/type.",
      "Open an event for tag context.",
      "Export journal for reports."
    ],
    "statuses": [
      "Unacknowledged alarms stand out with icon; acknowledged stay recorded."
    ],
    "errors": [
      "Missing expected event: check alarm condition and simulation time."
    ],
    "limits": [
      "Journal is simulation evidence, not a plant historian."
    ]
  },
  "run-recordings": {
    "title": "Recordings and replay",
    "purpose": "Record runs (input journal) for deterministic replay and test building.",
    "when": "Reproducible evidence or turning manual runs into tests.",
    "steps": [
      "Enable recording before running.",
      "Operate; stop recording.",
      "Replay and compare result hash.",
      "Build a test from the recording."
    ],
    "statuses": [
      "SoftPlc replay must match hash; external controllers are best-effort with warning."
    ],
    "errors": [
      "REC-E001: recording broken/not replayable."
    ],
    "limits": [
      "Recordings are kept until an engineer deletes them explicitly."
    ]
  },
  "run-snapshots": {
    "title": "State snapshots",
    "purpose": "Capture simulation state to restore a test condition quickly.",
    "when": "Before long operation chains or rare conditions.",
    "steps": [
      "Create snapshot at desired state.",
      "Name it and note conditions.",
      "Restore when needed; confirm losing current state."
    ],
    "statuses": [
      "Restore is blocked with reason when conditions mismatch."
    ],
    "errors": [
      "Incompatible snapshot version: recreate from current session."
    ],
    "limits": [
      "Snapshots do not replace locked verification baselines."
    ]
  },
  "run-controller": {
    "title": "PLC/PLCSIM control",
    "purpose": "Controller state and run/stop/mode commands via bridge.",
    "when": "Operating a PLCSIM instance during checks.",
    "steps": [
      "Check instance and mode.",
      "Send run/stop with sufficient role.",
      "Confirm state after command."
    ],
    "statuses": [
      "Unavailable commands show why; CPU state has text."
    ],
    "errors": [
      "BRG-E011: PLCSIM instance not running."
    ],
    "limits": [
      "Bridge SingleStep is not fully proven on rig yet (OQ-473)."
    ]
  },
  "verify-library": {
    "title": "Scenario library",
    "purpose": "Scenario templates by model with real PASS and FAIL samples to learn and reuse.",
    "when": "Starting a test set for new equipment/sequences.",
    "steps": [
      "Filter samples by model.",
      "Read preconditions and expected results.",
      "Apply to project and bind real PLC commands.",
      "Trial-run to confirm declared PASS/FAIL."
    ],
    "statuses": [
      "UNBOUND: no real PLC command bound; not a pass."
    ],
    "errors": [
      "VF-E001: invalid scenario schema."
    ],
    "limits": [
      "29 samples/9 models are fixtures; add company samples with real data."
    ]
  },
  "verify-sequences": {
    "title": "Verification sequences",
    "purpose": "Write start/stop steps, permissives and NA for equipment/process sequences.",
    "when": "Verifying start/stop sequences such as crushers.",
    "steps": [
      "Pick equipment group and commands.",
      "Write start/stop steps in order.",
      "Declare permissives and NA with reasons.",
      "Save and run verification."
    ],
    "statuses": [
      "Unbound steps show UNBOUND explicitly."
    ],
    "errors": [
      "SEQ-E001: invalid sequence or binding."
    ],
    "limits": [
      "Crusher sample remains UNBOUND without real group command."
    ]
  },
  "verify-generate": {
    "title": "Automatic test generation",
    "purpose": "Generate tests from data/equipment with preview before saving.",
    "when": "Quick coverage for many similar devices.",
    "steps": [
      "Pick generation scope.",
      "Preview generated tests.",
      "Deselect unneeded items, confirm save.",
      "Run the generated set."
    ],
    "statuses": [
      "Generated tests record their origin."
    ],
    "errors": [
      "VF-E002: cannot generate — missing inputs named in diagnostic."
    ],
    "limits": [
      "Generated tests still need engineering review before FAT."
    ]
  },
  "verify-builder": {
    "title": "Test builder",
    "purpose": "Build tests manually or from recordings; isolated drafts are not evidence until saved officially.",
    "when": "Custom scenarios without a template.",
    "steps": [
      "Create draft, add steps and expectations.",
      "Trial-run the draft.",
      "Save officially to tests/manual.",
      "Run through gate to become evidence."
    ],
    "statuses": [
      "Drafts are labelled and excluded from gate."
    ],
    "errors": [
      "VF-E003: invalid built test with error position."
    ],
    "limits": [
      "Builder writes only tests/manual/**; project.* cannot shadow core."
    ]
  },
  "verify-tests": {
    "title": "Test list and Test Center",
    "purpose": "View, run and track flakiness of all project tests.",
    "when": "Daily logic work and before gate.",
    "steps": [
      "Filter by status/model.",
      "Run selected or all.",
      "Open failing tests for detail and flaky history."
    ],
    "statuses": [
      "Flaky is labelled; PASS/FAIL keep system wording with icons."
    ],
    "errors": [
      "VF-E004: infrastructure run error, distinct from business FAIL."
    ],
    "limits": [
      "A fixed flake turning red again is a real failure."
    ]
  },
  "verify-runs": {
    "title": "Verification runs and gate",
    "purpose": "Append-only run history, gate verdict, expiring waivers, CLI blocking on red gate.",
    "when": "Each official test run and before baseline/FAT.",
    "steps": [
      "Run the test set to completion.",
      "Read gate verdict and failing tests.",
      "Request waiver with reason/expiry if accepting risk.",
      "Lock baseline when gate passes or waiver is valid."
    ],
    "statuses": [
      "Cancelled is not evidence; expired waiver turns gate red again."
    ],
    "errors": [
      "VF-E005: invalid run/gate."
    ],
    "limits": [
      "Runs are kept indefinitely; deletion is explicit and audited."
    ]
  },
  "verify-compare": {
    "title": "Run/baseline comparison",
    "purpose": "Compare two runs or baselines for result and definition differences.",
    "when": "Investigating regressions after logic changes.",
    "steps": [
      "Pick two objects to compare.",
      "Review differences by test/status.",
      "Open differing items."
    ],
    "statuses": [
      "Differences are categorised with text, not colour alone."
    ],
    "errors": [
      "Cannot compare: different kinds/schema versions."
    ],
    "limits": [
      "Comparison does not decide which side is right."
    ]
  },
  "verify-coverage": {
    "title": "Verification coverage",
    "purpose": "Planned versus proven coverage by equipment/requirement, kept separate.",
    "when": "Test planning and before FAT.",
    "steps": [
      "View coverage by module/equipment.",
      "Open uncovered items to generate/build tests.",
      "Rerun to turn planned into proven."
    ],
    "statuses": [
      "Planned and proven are shown separately."
    ],
    "errors": [
      "Unexpectedly low coverage: check UNBOUND bindings."
    ],
    "limits": [
      "High coverage does not guarantee test quality; see mutation."
    ]
  },
  "verify-dashboard": {
    "title": "Verification dashboard",
    "purpose": "Gate, waivers, flaky tests and quality trend for the project.",
    "when": "Review meetings and before FAT.",
    "steps": [
      "Read current gate verdict and latest run pass rate (percent, 0–100).",
      "Check valid waivers and flaky tests.",
      "Drill into run detail."
    ],
    "statuses": [
      "Gate verdict with icon/text; expiring waivers warn."
    ],
    "errors": [
      "Empty figures: no official run yet."
    ],
    "limits": [
      "Dashboard is a data snapshot; rerun gate to refresh."
    ]
  },
  "verify-baselines": {
    "title": "Verification baselines",
    "purpose": "Lock definitions and gate-passing results into an immutable baseline for FAT.",
    "when": "Gate passed and FAT/release preparation.",
    "steps": [
      "Check gate pass/valid waiver and matching hash.",
      "Create baseline; it locks immediately when eligible.",
      "Later definition changes show Dirty versus baseline."
    ],
    "statuses": [
      "Locked is immutable; Dirty means definitions diverged."
    ],
    "errors": [
      "VF-E006: cannot lock baseline — missing condition named."
    ],
    "limits": [
      "Dirty baselines cannot attach to signing FAT sessions."
    ]
  },
  "verify-equivalence": {
    "title": "Equivalence checking",
    "purpose": "Compare behaviour of two program/config versions under identical stimuli.",
    "when": "Refactoring logic or changing program versions.",
    "steps": [
      "Pick two versions and stimulus set.",
      "Run equivalence.",
      "Inspect first divergence with context."
    ],
    "statuses": [
      "Divergence shows time and signal; pass states compared scope."
    ],
    "errors": [
      "EQ-E001: equivalence cannot run.",
      "EQ-W001: comparison scope incomplete warning.",
      "EQ-W006/EQ-W007: a compare.tags/ignore pattern matches no numeric/bool I/Q tag — compared scope is narrower than declared; warning only, fix the glob spelling or drop the pattern in this project copy.",
      "EQ-E004: compare.tags matches zero tags or ignore swallows all — nothing left to compare; also shown in Problems."
    ],
    "limits": [
      "Equivalence holds only for executed stimuli, not formal proof."
    ]
  },
  "verify-mutation": {
    "title": "Mutation testing",
    "purpose": "Measure test quality with mutants: good tests kill mutants; survivors need classification.",
    "when": "Periodically or when coverage looks high but tests feel weak.",
    "steps": [
      "List mutants by scope.",
      "Run sample/full with recorded seed.",
      "Classify survivors: equivalent or missing test.",
      "Add tests and watch score trend."
    ],
    "statuses": [
      "Killed/Survived with text; score always shows denominator."
    ],
    "errors": [
      "MUT-E001: mutation run error with seed."
    ],
    "limits": [
      "Mutation score indicates test quality, not vendor FAT evidence."
    ]
  },
  "fat-procedures": {
    "title": "FAT procedures",
    "purpose": "Write acceptance procedures: manual/auto items, required evidence, Excel import via staging.",
    "when": "Before FAT, preparing acceptance documents.",
    "steps": [
      "Create from template or import Excel.",
      "Write items, expectations, required evidence.",
      "Review and attach locked baseline.",
      "Open FAT session from procedure."
    ],
    "statuses": [
      "Evidence-required items do not pass with arbitrary artifacts."
    ],
    "errors": [
      "FAT-E001: invalid procedure schema."
    ],
    "limits": [
      "No company FAT template yet (X-009); sample is crusher fixture."
    ]
  },
  "fat-sessions": {
    "title": "FAT sessions",
    "purpose": "Execute procedures on an immutable snapshot tied to a locked baseline; append-only results supersede older ones.",
    "when": "Official FAT/SAT sessions.",
    "steps": [
      "Open session from procedure and locked baseline.",
      "Execute items, record results and evidence.",
      "Raise punch/deviation for failures.",
      "Complete and move to witness/signing.",
      "Progress shows all steps plus the required gate count (e.g. 6/6 steps · required 5/5 with a note step); accented display names work."
    ],
    "statuses": [
      "Dirty invalidates session and blocks recording/signing.",
      "Superseded results remain in history."
    ],
    "errors": [
      "FAT-E002: invalid session operation with missing condition."
    ],
    "limits": [
      "Sessions on dirty baselines are not signing evidence."
    ]
  },
  "fat-punch": {
    "title": "Punch and deviation",
    "purpose": "Manage A/B/C punch items, waivers and separately approved deviations.",
    "when": "On defects or procedure deviations.",
    "steps": [
      "Create punch with A/B/C level.",
      "Track fix and retest.",
      "Punch waiver: engineer fills waiver reason + expiry, then Transition: waived; missing reason/expiry or a past expiry is blocked with PUN-E003.",
      "Close after fix and retest."
    ],
    "statuses": [
      "Open punch A blocks signing; expired waiver blocks again."
    ],
    "errors": [
      "PUN-E001: invalid punch or state transition."
    ],
    "limits": [
      "Closing never erases history; changes are audited."
    ]
  },
  "fat-witness": {
    "title": "FAT witness",
    "purpose": "Witness personally confirms current results; engineers cannot substitute.",
    "when": "End of FAT session before signing.",
    "steps": [
      "Witness signs in with witness role.",
      "Review current results and punch.",
      "Confirm; confirmation binds to current results."
    ],
    "statuses": [
      "Missing witness confirmation blocks signing; changed results need reconfirmation."
    ],
    "errors": [
      "FAT-E003: invalid witness confirmation."
    ],
    "limits": [
      "In-app confirmation does not replace paper minutes if contract requires them."
    ]
  },
  "fat-signing": {
    "title": "FAT lite signing",
    "purpose": "Engineer and witness lite-sign the session content hash when punch A is clean/waived; signed record is immutable.",
    "when": "Session complete, witness confirmed, eligible to sign.",
    "steps": [
      "Check signing conditions on session screen.",
      "Engineer signs, witness signs.",
      "Export FAT package with signature record and hash."
    ],
    "statuses": [
      "Signed is immutable; content edits break the hash visibly."
    ],
    "errors": [
      "FAT-E004: cannot sign — missing condition named."
    ],
    "limits": [
      "Lite signing is not legal PKI/OTP (D-018)."
    ]
  },
  "fat-loopcheck": {
    "title": "Loop check / SAT",
    "purpose": "Generate loop checklists from tags/equipment, analogue tolerance 1% span configurable, automatic verdict, never auto-forces DO/AO.",
    "when": "Field loop checks / SAT.",
    "steps": [
      "Generate checklist; missing schema items are explicit.",
      "Enter measurements or import Excel via staging.",
      "System verdicts by tolerance.",
      "Export HTML/XLSX and verifiable ZIP."
    ],
    "statuses": [
      "Out-of-tolerance analogue shows Failed with measured value and limits."
    ],
    "errors": [
      "LOOP-E001: invalid loop check.",
      "PKG-E001: package export/verify error."
    ],
    "limits": [
      "No automatic DO/AO forcing; field work follows plant safety procedure."
    ]
  },
  "reports": {
    "title": "Reports and FAT package",
    "purpose": "Deterministic self-contained HTML, XLSX/JSON/JUnit, PDF when Chromium exists; ZIP package with manifest and SHA256SUMS verifiable without DB.",
    "when": "After FAT/verification, for handover.",
    "steps": [
      "Pick session/run and report format.",
      "Preview; incomplete sessions export DRAFT only.",
      "Export ZIP package.",
      "Verify package independently before handover."
    ],
    "statuses": [
      "DRAFT is stamped clearly; official only when complete/signed."
    ],
    "errors": [
      "RPT-E001: report generation error.",
      "PKG-E002: package verification failed with differing file."
    ],
    "limits": [
      "PDF depends on available Chromium; otherwise printable HTML, never a fake PDF.",
      "In-package verify cannot detect editing both manifest and SHA256SUMS."
    ]
  },
  "audit": {
    "title": "Audit log",
    "purpose": "Append-only log of important changes: who, when, which object; witness read-only.",
    "when": "Tracing changes or reviewing acceptance records.",
    "steps": [
      "Filter by object/person/time.",
      "Open record detail.",
      "Cross-check baseline/session."
    ],
    "statuses": [
      "Audit records cannot be edited/deleted via UI."
    ],
    "errors": [
      "No records: check filters and time range."
    ],
    "limits": [
      "Audit lives in project DB; back it up per project procedure."
    ]
  },
  "overview": {
    "title": "VCS feature overview",
    "purpose": "Feature map following the six workflow groups of the menu: Overview, Design & data, Control & simulation, Verification & acceptance, Training, System. Each item links to step-by-step workflow and the real screen.",
    "when": "First time using VCS, or locating a feature.",
    "steps": [
      "Overview: project list and project dashboard with the six workflow-group cards.",
      "Design & data: IO/tag-list import, consistency, topology, process model and the Libraries data packs (built-in/workspace/project, per-project enable with hash-pinned lock, upgrade with diff/impact preview).",
      "Control & simulation: controller/PLCSIM, simulation run with watch/scope/faults/events, recordings/snapshots, HMI and the read-only 3D Twin.",
      "Verification & acceptance: scenario library, sequences, builder, test runs, gate/baseline, equivalence, mutation, audit, FAT (procedures, sessions, punch, witness, lite signing, loop check/SAT) and reports/FAT package.",
      "Training: scenarios, instructor/trainee sessions, checkpoints and hash-verified debrief.",
      "System: environment, settings, legacy screens and Help. Groups with no module your role can open are hidden from the menu."
    ],
    "statuses": [
      "Passed/Failed/Blocked/Dirty/Locked/Waived/Unbound always carry icon plus text.",
      "Menu/card group colour is workflow orientation, not a status/alarm; strong colour (red/yellow) is for real abnormal states, HMI-calm stays neutral per ISA-101."
    ],
    "errors": [
      "Cannot find a feature: search Help by keyword or diagnostic code.",
      "Placeholder screens state their planned phase; the feature is not out yet."
    ],
    "limits": [
      "A process model that is not modelApproved and the synthetic twin fixture are not FAT/field evidence; packs have no PKI signature yet, hash is the only anchor.",
      "Not yet proven on company PLC/SCADA; samples are synthetic fixtures."
    ]
  },
  "overview-data": {
    "title": "Data module overview",
    "purpose": "Where project data enters VCS and is cross-checked: sources/import, consistency, topology, design review, references.",
    "when": "At project start, on new IO/tag lists, before verification.",
    "steps": [
      "Import data sources (Excel/CSV/tag list).",
      "Run consistency checks.",
      "Review equipment topology.",
      "Work design-review findings.",
      "Trace references before rename/delete."
    ],
    "statuses": [
      "Consistency errors block later steps; warnings need review."
    ],
    "errors": [
      "Import format errors: see SRC/IO codes and fix the source file."
    ],
    "limits": [
      "No real SCADA sample yet (X-012); SCADA import is fixture-based."
    ]
  },
  "overview-run": {
    "title": "Run module overview",
    "purpose": "Run control programs on SoftPlc or PLCSIM via bridge, watch tags/charts/events, inject faults, record for replay.",
    "when": "Checking logic before FAT, reproducing faults, acceptance demos.",
    "steps": [
      "Open Run overview, pick controller, start.",
      "Watch tags, force values when needed.",
      "Scope charts with triggers.",
      "Inject faults, read Events.",
      "Record sessions for replay or test building."
    ],
    "statuses": [
      "Running/Paused with icons; SCADA writes take effect next step."
    ],
    "errors": [
      "Controller disconnected: check bridge/PLCSIM instance and BRG codes."
    ],
    "limits": [
      "Dev VM has no PLCSIM runtime; real PLC behaviour is proven only on the rig."
    ]
  },
  "overview-verify": {
    "title": "Verification module overview",
    "purpose": "Turn requirements into runnable tests: scenario library, sequences, generation, builder, runs/gate, baseline, equivalence, mutation.",
    "when": "After data stabilises and before FAT; rerun the gate after logic changes.",
    "steps": [
      "Pick/write scenarios or sequences.",
      "Generate tests or build manually.",
      "Run tests, read gate verdict.",
      "Lock baseline when gate passes.",
      "Equivalence compares behaviour; mutation measures test quality."
    ],
    "statuses": [
      "PASS/FAIL keep system wording with icons; UNBOUND means no real PLC command bound.",
      "Waived shows reason and expiry."
    ],
    "errors": [
      "Gate red: open the run for failing tests and VF codes."
    ],
    "limits": [
      "Samples are fixtures; no real company FAT data yet (X-009)."
    ]
  },
  "overview-fat": {
    "title": "FAT / acceptance overview",
    "purpose": "Factory acceptance: FAT procedures, sessions on locked baselines, punch/deviation, witness, lite signing, loop check/SAT, evidence package.",
    "when": "Preparing and running FAT/SAT with customer/witness.",
    "steps": [
      "Write FAT procedure from template or Excel.",
      "Open session on locked baseline, execute items.",
      "Record punch/deviation.",
      "Witness confirms, lite-sign when eligible.",
      "Export and independently verify the FAT package."
    ],
    "statuses": [
      "Dirty invalidates signing; open punch A blocks signing.",
      "Signed is immutable; changes need a new record."
    ],
    "errors": [
      "Cannot sign: the notice names the missing condition."
    ],
    "limits": [
      "Lite signing is not legal PKI/OTP signature (D-018 open).",
      "No external hash anchor yet; editing both manifest and SHA256SUMS is not detectable in-package."
    ]
  },
  "hmi-screens": {
      "title": "HMI workspace, runtime and designer",
      "purpose": "Screen grid with thumbnails, symbols used, reached-from, screen templates and runtime/designer/kiosk entry points.",
      "when": "When creating a screen, checking unreachable screens, or operating/designing a screen.",
      "steps": [
          "Search by id/title; read the start-screen badge and unreachable label.",
          "Use Run to operate, Design to edit, Kiosk to hide page chrome.",
          "Create from blank/overview/motor templates; the motor template only adds START/STOP buttons when you supply tags.",
          "In runtime, momentary buttons hold while pressed and release on pointer-up/disconnect; successful writes enter the operator log."
      ],
      "statuses": [
          "Thumbnails are simplified widget shapes; runtime states use text/icons, not colour alone.",
          "On disconnect: a stale-data banner shows and widgets display ?."
      ],
      "errors": [
          "HMI-E003: no screen with the selected id.",
          "HMI-E001/HMI-E007: invalid screen/template — read the diagnostic location."
      ],
      "limits": [
          "Templates never invent tags/equipment; no tag means no START/STOP buttons.",
          "Kiosk does not lock trainees out of the shell yet; hard locking belongs to the training phase."
      ]
  },
    "overview-intake": {
      "title": "Read a PLC archive without TIA",
      "purpose": "Quickly inspect a PLC archive file (.zap21/.zip) with the rung sidecar bundled with VCS: program/tag/routine counts, diagnostics, opaque protected blocks and a fingerprint, without opening TIA Portal.",
      "when": "When receiving an archive from a vendor or colleague, before formal import, or to confirm what an archive contains and whether it is readable.",
      "steps": [
        "Run vcs intake doctor to check the rung sidecar is ready (manifest, SHA-256, doctor).",
        "Run vcs intake inspect <file> to read the archive and see counts/diagnostics/fingerprint.",
        "Read INTAKE-* diagnostics if the file is rejected or has protected/saved-state blocks.",
        "Use the Openness exporter for FAT-grade data; rung is intake/advisory only."
      ],
      "statuses": [
        "Exit 0: readable. Exit 2: file rejected/corrupt/over limits. Exit 3: sidecar unavailable.",
        "The Data → Intake screen (/p/:p/data/intake) uploads archives and shows viewer/xref/coverage, tag staging and advisory snapshot-vs-snapshot diff/baselines; the health API reports sidecar readiness."
      ],
      "errors": [
        "INTAKE-E001/E002: binary missing or checksum mismatch — place the pinned binary in the kit, never rely on PATH.",
        "INTAKE-W001: know-how protected blocks show name/kind only, logic is not read."
      ],
      "limits": [
        "The viewer shows only model-retained content; opaque/protected logic is not drawn, and the Openness exporter remains the FAT source.",
        "Fingerprints compare only within the rung reading path, not against Openness exports.",
        "VCS never downloads rung automatically and never bypasses know-how protection."
      ]
    },
    "intake-viewer": {
          "title": "Upload an archive, use the viewer and tag staging",
          "purpose": "Data → Intake screen: upload a PLC archive (.zap*/.zip), view inventory/tags/routines/xref/coverage with protected blocks as name/kind/number only, then preview the diff and tick tags into tags.yaml.",
          "when": "When you receive a PLC archive and need to know what is inside, where tags are used, and bring controller-scope tags into the project under control.",
          "steps": [
                "An engineer picks the archive file, ticks the store-in-.vcs/ confirmation, then Upload + inspect; large files run as a background io job.",
                "Read real counts/coverage, program/data type/add-on/task/module inventory, the tag table, and search by name/address.",
                "Open routines/networks: ladder/text shows model-retained content; opaque/protected shows kind/reason only, never logic.",
                "Read xref: ladder operands read/write/read_write, text := assignment is write and the rest unknown; conditionFor shows which instruction a tag conditions.",
                "Click Preview diff in Tag staging: add/unchanged/conflict/skipped with reasons; absent existing tags are kept.",
                "Tick the add tags you want and Commit; conflicts wait for a manual decision, and a tags.yaml hash change since preview blocks everything.",
                "Export tags CSV/XLSX when you need an external table; witness/instructor view/export/preview, trainee gets 403."
          ],
          "statuses": [
                "Sidecar health unavailable: intake is explicitly off, the rest of the server keeps running.",
                "Missing artifacts (another machine without .vcs/): the ledger entry shows an honest INTAKE-E016 error; restore .vcs/ or upload again."
          ],
          "errors": [
                "INTAKE-E015: upload exceeds the stream cap — check it is the right original file; the cap is never raised silently.",
                "INTAKE-E017: conflict/skipped selected or tags.yaml changed — preview again and commit only the add group.",
                "INTAKE-W005: program-scope/address-less/UDT tags are skipped with reasons; names/types are never silently changed."
          ],
          "limits": [
                "Original file + snapshot live in .vcs/artifacts/ outside git; removing the ledger entry retains artifacts for gc dry-run.",
                "Rung is intake/advisory only; the Openness exporter remains the FAT source of truth, and fingerprints do not compare across exports.",
                "The unverified Windows rung binary (OQ-619) is refused execution until its real SHA-256 is measured."
          ]
    },
    "intake-diff": {
          "title": "Set an advisory baseline, diff archives and export a change report",
          "purpose": "Compare two PLC archive snapshots from the same rung read path (program/routine/rung/tag/interface/protected/xref), set an advisory baseline from an intaken archive, read the evidence-grade label and export a verifiable HTML/XLSX/JSON/ZIP change report.",
          "when": "When a new archive arrives and you need to know how the program differs from the previous one at advisory level, before the official Openness export/FAT.",
          "steps": [
                "Upload both archives on Data → Intake; an engineer selects the original archive and sets an advisory baseline (ledger reference + audit, no FAT lock).",
                "Pick the left side as an archive or baseline, the right side as the comparison archive, then Run advisory diff.",
                "Read the added/removed/changed/unknown-protected table: logic is program change, documentation is comment/description/title only; quoted names are normalized so they do not create false diffs.",
                "Read the evidence-grade label and each blocking reason (protected/opaque/diagnostics/pendingEdits/rung version mismatch).",
                "Export the HTML/XLSX/JSON change report or ZIP; verify the package with vcs intake diff-verify <package.zip> (exit 0 ok, 2 mismatch, 3 corrupt).",
                "CLI parity: vcs intake diff <snapshotA.json> <snapshotB.json> gives the same summary as the API."
          ],
          "statuses": [
                "evidence-grade-advisory: both sides read fully enough for the coverage bar; advisory-insufficient-coverage: label blocked with INTAKE-W006 reasons.",
                "unknown-protected: protected logic is unreadable, never concluded equal even when fingerprints match.",
                "Witness/instructor can view diffs and export; only engineers create/delete baselines; trainees get 403."
          ],
          "errors": [
                "INTAKE-E018: snapshots differ in modelVersion/convention or the baseline is dangling/pin-mismatched — re-intake with the same rung version or set a new baseline.",
                "INTAKE-W006: evidence-grade label blocked by coverage — read each reason and cross-check with the Openness exporter before concluding."
          ],
          "limits": [
                "The diff is advisory on the readable rung model, not FAT evidence or a FAT conclusion; the Openness exporter remains the FAT source of truth.",
                "The real _mod.zap21 diff from the rig has NOT RUN (X-013) — no claim yet that the diff catches real PLC changes.",
                "Advisory baselines can be deleted and do not lock the archive; deleting the source archive leaves a clearly shown dangling baseline."
          ]
    },
    "intake-cli": {
      "title": "Check a PLC archive with the CLI",
      "purpose": "Workflow to check a PLC archive with vcs intake doctor/inspect and read counts, diagnostics and fingerprint before deciding the next import step.",
      "when": "Whenever a new archive arrives or an archive looks corrupt or like the wrong version.",
      "steps": [
        "Run vcs intake doctor; on exit 3 fix the binary/manifest per the diagnostic and retry.",
        "Run vcs intake inspect <file> (add --json for machine reading, --timeout-ms for large files).",
        "Compare program/data type/tag/routine/rung/text line counts with expectations.",
        "Read diagnostics: protected opaque and saved-state-only are warnings, not read failures.",
        "Record the fingerprint with the intake record to compare later archives on the same path; diff two snapshots with vcs intake diff and verify a change report package with vcs intake diff-verify."
      ],
      "statuses": [
        "Exit 0 readable; exit 2 file rejected/corrupt/over limits; exit 3 sidecar unavailable/checksum mismatch/doctor failure.",
        "Hostile archives (traversal, symlink, zip bomb, encryption) are blocked before the sidecar runs."
      ],
      "errors": [
        "INTAKE-E005/E006/E007: corrupt archive, unsafe entry or over limits — request the original file again, do not hand-fix the zip.",
        "INTAKE-E008: rung refused the file (not a readable PLC project) — check the file/format."
      ],
      "limits": [
        "Default limits: file ≤1 GiB, ≤100,000 entries, declared uncompressed ≤4 GiB, compression ratio ≤100:1, 120 s timeout.",
        "Inspect results never print protected logic and do not replace the Openness exporter for FAT."
      ]
    },
    "intake-diagnostics": {
      "title": "INTAKE-* diagnostic codes",
      "purpose": "Explains INTAKE-* codes when the rung sidecar is missing/wrong, an archive is rejected, or an archive has protected blocks/saved state.",
      "when": "When the CLI/API returns an INTAKE-* diagnostic or health available=false.",
      "steps": [
        "Read the code and hint; E codes block, W codes warn while still readable.",
        "Missing/wrong binary: place the pinned rung 0.1.0 binary in the kit or set VCS_RUNG_BIN explicitly.",
        "Rejected archive: request the original file from TIA again, do not hand-edit zip structure.",
        "Protected/saved-state: record the limitation and use the Openness exporter for full interfaces."
      ],
      "statuses": [
        "INTAKE-E001 binary missing, E002 checksum mismatch/unverified, E003 doctor failure or version mismatch.",
        "INTAKE-W001 protected opaque, W002 saved-state-only, W003 env override in use."
      ],
      "errors": [
        "A checksum mismatch means the binary does not match the pinned manifest — do not continue, replace it from the right source.",
        "Over-limit/zip-bomb archives are blocked before spawn to protect the machine."
      ],
      "limits": [
        "Unavailable health does not crash VCS; only intake is explicitly off.",
        "An unverified Windows binary in the manifest is refused execution until its real SHA-256 is measured."
      ]
    },
  "overview-alarm": {
  "title": "Alarm overview: definitions, state machine, ack and history",
  "purpose": "Map of the P6.4.1–P6.4.2 alarm feature: strict alarms/alarms.yaml definitions, a deterministic sim-time engine in the gateways phase, AlarmList + banner, role-based ack/shelve including bulk, append-only history, chattering/standing/flood statistics and tag/C&E suggestion previews.",
  "when": "When simulation/FAT needs operator alarms — high temperature, fan fault, low level — with a trace of who acked and when (sim + wall).",
  "steps": [
    "Define alarms/alarms.yaml (classes + alarms) or review tag/C&E suggestion previews and tick-commit them (engineer only).",
    "Check definitions with vcs alarms validate <project> before opening; a broken file blocks opening instead of running wrong alarms silently.",
    "Run the simulation and open HMI → Alarm list (the banner reports active-unack shell-wide) or the Alarm panel in Run → Events.",
    "Ack active-unack/cleared-unack alarms (engineer/witness/instructor; trainee view-only), shelve with a time limit when the alarm is shelvable.",
    "Read history in the same Events screen (alarm source) or GET /api/v1/alarms/history — append-only, never editable."
  ],
  "statuses": [
    "normal → active-unack → active-ack → normal; clearing before ack gives cleared-unack, ack then is returned.",
    "ack: none activates straight to active-ack and clears to normal; suppressed/shelved are shown as text, not colour only."
  ],
  "errors": [
    "ALM-E001/E002: alarms.yaml strict-schema violation, duplicate id or unknown class — fix at the reported line/column.",
    "ALM-E006: ack while the alarm is not waiting for ack; ALM-E005: shelving a non-shelvable alarm."
  ],
  "limits": [
    "AlarmList lives in the current HMI (Q1=A); a separate HMI workspace is not built yet. Default statistics thresholds are not yet rationalized on real data.",
    "Suggested 90/10% range thresholds are preview defaults; an engineer must review them against real operation before committing."
  ]
},
  "alarm-list": {
  "title": "Alarm list: filter, bulk ack, configuration, statistics",
  "purpose": "Full AlarmList screen under HMI → Alarm list (P6.4.2): shell-wide active-unack banner, state/class/text filters, bulk ack/shelve/unshelve, filtered history with CSV/JSON export, chattering/standing/flood statistics, direct configuration edit with atomic etag, and tick-to-commit suggestions.",
  "when": "When operation/FAT needs handling many alarms at once, reviewing chattering/standing alarms, editing limit/message directly, or exporting history as evidence.",
  "steps": [
    "Open HMI → Alarm list (or the alarm banner, or the Alarm panel in Run → Events); filter by state/class/text and tick the alarms to handle.",
    "Bulk Ack/Shelve 15 min/Unshelve: results are shown per item with codes; a failed item does not cancel successful ones, duplicate ids reject the whole request (ALM-E009).",
    "History: filter by alarm/event kind, load the table, then export CSV/JSON for exactly that filter; hitting the export cap shows an explicit truncated flag — narrow the filter.",
    "Statistics: load chattering/standing/flood computed from history with the statistics thresholds in alarms.yaml (defaults: chattering >3 transitions/10m, standing >24h, flood >10 activations/10m); defaults are not yet rationalized on real data.",
    "Configuration (engineer only): load the configuration, edit source/type/limit/deadband/onDelay/class/ack/shelvable/message and statistics, add/remove alarms, then Save — atomic write with etag; if the file changed since load you get 409 with nothing overwritten, reload and edit again.",
    "Suggestions: preview tag/C&E evidence, tick items to accept (duplicate-id conflicts cannot be ticked), then commit with the etag; engineer only.",
    "Test/HMI/run expressions read alarm state via @ALM:<id>.state/.active/.unack/.condition/.suppressed/.shelved; unknown id/field is a compile error and alarm self-reference is blocked."
  ],
  "statuses": [
    "The banner shows only while active-unack alarms exist and dismisses for the current set — a newly activated alarm shows it again; it is hidden on the AlarmList screen itself.",
    "Trainee can view/filter/export but ack/shelve returns 403; witness/instructor can ack/shelve; only engineer edits configuration and commits suggestions.",
    "Successful ack/shelve/unshelve while recording enters the journal (alarm.ack/shelve/unshelve) so replay recreates the state; failures never enter the journal."
  ],
  "errors": [
    "ALM-E009: invalid bulk/configuration request (empty, duplicate ids, etag mismatch) — nothing is applied for a wholly rejected request.",
    "ALM-E001 when saving configuration: unknown key/strict-schema violation with the field path; ALM-E008 suggestion conflict/etag — preview/reload and retry."
  ],
  "limits": [
    "Statistics come from recorded history with a read cap: when the cap is hit, conclusions are a lower bound and the screen says so.",
    "Statistics thresholds and suggestions are defaults not yet measured on real vendor alarm data; rationalisation needs field data (OQ-637)."
  ]
},
  "alarm-engine": {
  "title": "Operating alarms: activation, ack, shelve and suggestion previews",
  "purpose": "Full workflow for the core alarm engine: high/low/deviation/rate/discrete/expr types, deadband, on/offDelay, suppressWhen, role-based ack and etag-checked suggestion commits.",
  "when": "When adding alarms, when an alarm activates during simulation/FAT, or when temporarily shelving an alarm with a known cause.",
  "steps": [
    "Define the alarm in alarms/alarms.yaml: id, source (tag, eng(TAG) or expression), type, limit, deadband, onDelay/offDelay, class, vi/en message.",
    "Run vcs alarms validate to check schema and source compilation; vcs alarms suggest only prints a preview and writes nothing.",
    "To accept suggestions: review evidence via GET /api/v1/alarms/suggest, tick items and POST commit with the etag (engineer only); duplicate-id conflicts cannot commit.",
    "Run the simulation: the condition must hold continuously for onDelay before activation; inside the deadband the alarm holds state without chattering.",
    "Ack in the Alarm panel under Run → Events; shelve 15 minutes (or another duration via API) only for shelvable alarms — expiry unshelves and re-activates if the condition still holds.",
    "Cross-check alarm history in Events: activated/cleared/acknowledged/returned/shelved with sim ms, wall time, actor and role."
  ],
  "statuses": [
    "active-unack needs ack; active-ack is acknowledged with the condition present; cleared-unack has cleared but still needs ack.",
    "suppressed while suppressWhen holds: no new activation, and delays recount after unsuppression.",
    "Trainee can view alarms/history but ack returns 403; witness/instructor can ack/shelve; only engineer commits suggestions."
  ],
  "errors": [
    "ALM-E003: source/suppressWhen type error or unknown tag; ALM-E004: ackWriteTag is not a Bool or does not exist.",
    "ALM-E008: suggestion commit after the file changed since preview (etag mismatch) or with a conflict item — preview again and re-tick, never overwrite silently.",
    "ALM-W002: ack is recorded but writing ackWriteTag to the PLC failed — check tag write ownership/permissions."
  ],
  "limits": [
    "The engine runs on sim time, not wall clock: the same value sequence yields the same event sequence and replay hash.",
    "@ALM:<id>.state/.active/.unack/.condition/.suppressed/.shelved is wired into test/HMI/run expressions (P6.4.2); unknown id/field is a compile error and self-reference is blocked.",
    "Chattering/standing/flood statistics are on the AlarmList screen; threshold rationalisation needs real alarm data (OQ-637)."
  ]
},
  "alarm-diagnostics": {
  "title": "ALM-* diagnostic codes",
  "purpose": "Explains ALM-* codes when alarms.yaml is broken, ack/shelve is invalid, or a suggestion commit conflicts.",
  "when": "When project opening is blocked by alarms.yaml, the Alarm panel shows a diagnostic, or API/CLI returns an ALM-* code.",
  "steps": [
    "Read the code, line/column and hint; fix definitions for ALM-E001/E002 and source/ackWriteTag for ALM-E003/E004.",
    "For ack/shelve errors, check the current state in the panel before retrying.",
    "For suggestion commit errors, preview again for a fresh etag and untick conflict items."
  ],
  "statuses": [
    "ALM-E001 strict schema (including misspelled unknown keys), E002 duplicate id/unknown class, E003 bad source, E004 bad ackWriteTag.",
    "ALM-E005 invalid shelve, E006 ack in wrong state, E007 unknown alarm, E008 commit conflict/etag, E009 invalid bulk/configuration request.",
    "ALM-W001 duplicate-id suggestion conflict, W002 ackWriteTag write failed after ack."
  ],
  "errors": [
    "Editing alarms.yaml into a broken state while the project is open keeps the previous definitions and shows diagnostics in Problems/panel without crashing the simulation.",
    "Do not hand-edit alarm history in the DB: triggers block UPDATE/DELETE (STO-E002); history is append-only evidence."
  ],
  "limits": [
    "Alarm diagnostics do not replace FAT conclusions; alarms are operator warnings in simulation and real thresholds need field data."
  ]
},
  "overview-hmi": {
      "title": "HMI workspace, symbols, trend and operator log overview",
      "purpose": "Map of M6.4 HMI: screen workspace, symbol manager, runtime/designer/kiosk, trend/tag history, AlarmList and the append-only operator log.",
      "when": "When starting HMI operation/design or tracing who wrote a tag.",
      "steps": [
          "Open the HMI workspace for screens, thumbnails, start screen and used-where.",
          "Open the Symbol manager to import SVG or edit project symbol metadata.",
          "Run the runtime to operate; every successful tag write enters the operator log.",
          "Open Trend to read tag history by sim time and export CSV/PNG by role.",
          "Read the operator log (engineer/witness/instructor) or AlarmList for alarms."
      ],
      "statuses": [
          "The start screen carries a text badge; unreachable screens are labelled.",
          "Standard/project/overrides-standard symbols carry text labels with previews."
      ],
      "errors": [
          "HMI-E005: SVG failed the strict sanitizer — fix the SVG, do not bypass it.",
          "HMI-E007: invalid HMI workspace/symbol/operator-log request or etag conflict."
      ],
      "limits": [
          "Trend HM-03 (P6.4.4) and faceplate HM-04 (P6.4.5) have landed; the P6.4.6 training engine has landed (minimal panel), instructor/trainee in P6.4.7.",
          "Kiosk currently only hides page chrome; it does not lock trainees out of the shell."
      ]
  },
  "hmi-symbols": {
      "title": "Symbol manager and SVG import",
      "purpose": "Browse standard + project symbols, used-where, import SVG through the strict sanitizer, edit metadata and delete project symbols by etag.",
      "when": "When the project needs its own symbols or must override a standard symbol.",
      "steps": [
          "Filter by category/search; select a symbol to see used-where.",
          "Import: enter id/title/category, pick an .svg file or paste SVG, press Import.",
          "On a project-symbol clash the server returns 409 with the etag; overwrite only via the explicit overwrite button.",
          "Edit/delete applies to project symbols only; import the same id to override a standard symbol."
      ],
      "statuses": [
          "Standard/Project/Overrides-standard are text labels; previews render only sanitized SVG.",
          "A successful import reports the id; standard overrides are called out."
      ],
      "errors": [
          "HMI-E005: script/event handler/external ref/data URI/DOCTYPE rejected, nothing written.",
          "HMI-E007: malformed id, clash without overwrite, or stale etag — reload and retry."
      ],
      "limits": [
          "No PNG import; SVG caps are 512 KB, 2000 elements, depth 64.",
          "Deleting a used symbol makes screens report it missing; check used-where first."
      ]
  },
  "operator-log": {
      "title": "Operator log — append-only operation journal",
      "purpose": "Records who (actor/role) wrote which tag, what value, on which screen, at sim ms and wall time; not editable via the normal API.",
      "when": "When tracing operator actions, cross-checking FAT, or cross-checking training scoring.",
      "steps": [
          "Operate in runtime: successful tag writes are logged automatically; Watch writes are not in this log.",
          "Filter by actor/role/kind/tag; export CSV/JSON as evidence.",
          "Explicit delete is engineer-only: enter a before-id mark plus reason and confirm; the audit entry remains."
      ],
      "statuses": [
          "Kinds include tag.write, momentary press/release, pulse and release on disconnect/pulse expiry.",
          "Trainees write only and cannot read even their own rows; witness/instructor read, engineer reads and deletes."
      ],
      "errors": [
          "HMI-E007: delete without mark/reason/confirm is rejected and deletes nothing.",
          "Exports capped at 5000 rows show a truncated warning — narrow the filter."
      ],
      "limits": [
          "Alarm ack, navigate, force/inject are not in the operator log in P6.4.3.",
          "Rows are kept indefinitely until an engineer deletes explicitly with audit."
      ]
  },
  "hmi-trends": {
      "title": "Trend and tag history",
      "purpose": "View tag history by sim time as pens (curves): live/history/pinned, cursor readouts, limit lines, CSV/PNG export and retention management.",
      "when": "When you need to see how a signal moved during a run, cross-check alarms/FAT, or keep trend evidence.",
      "steps": [
          "Live: the window scrolls with the newest sample; pick a 30s–24h window and an epoch to view an older axis.",
          "History: enter from/to sim ms and Query; Pinned: freeze the current window to read the cursor.",
          "Move over the chart to read each pen value at the cursor (step-fill).",
          "Editing pens/retention is engineer-only: add tag pens, label/colour/style/axis/limit line, set id + title, then Save trend to hmi/trends.json.",
          "CSV/PNG export is engineer/witness/instructor only; deleting history is engineer-only with a reason + confirmation, the audit stays."
      ],
      "statuses": [
          "An epoch is one sim-time axis: reset/restore/replay opens a new epoch; old samples are never overwritten or mixed.",
          "LTTB downsampling keeps shape, min-max keeps extremes; a note appears under the chart when downsampled.",
          "Limit lines are dashed with a text label; pen colours always pair with pen labels in the legend."
      ],
      "errors": [
          "HMI-E008: invalid pen/query/delete (string tag, bad range, missing confirmation/reason, retention not configured) — fix per the message; nothing was written or deleted.",
          "HMI-E002: pen tag does not exist — check the tag name case-sensitively.",
          "CSV truncated at the 50,000-row cap shows a warning — narrow the time range."
      ],
      "limits": [
          "Samples follow the configured sampleMs (default 1s sim), change points only; string tags and expression pens have no durable history (expression pens are live-only on HMI screens).",
          "Retention never deletes silently: history is kept indefinitely until an engineer deletes explicitly with audit.",
          "Trend is simulation evidence by sim time, not a substitute for the plant historian/SCADA."
      ]
  },
  "hmi-faceplates": {
        "title": "Equipment faceplates and MEM roles",
        "purpose": "Per-equipment operating popup for the core motor, VFD motor, on/off valve, control valve, analog, PID and group/sequence set: status, role values, MEM commands, mini trend.",
        "when": "When operating one specific device from an HMI screen, Watch, or the Faceplates page; when checking why a command is locked read-only.",
        "steps": [
              "Open a faceplate: click a symbol with onClick openFaceplate on the runtime, right-click a Watch row with equipment (or the Faceplate button), or HMI → Faceplates.",
              "Read the icon+text status and role table; an unbound role is shown explicitly, never as a fake value.",
              "Operate (engineer/trainee): Start/Open/Start group and VFD/valve setpoint are dangerous — click once to arm, wait for the button to change to the confirm label, then click again; Stop/Close/Auto/Man/Reset send immediately.",
              "Setpoint: enter a number in the range shown next to the field and Apply (dangerous ones confirm in two steps as above).",
              "View the 5-minute mini trend in the popup or open the full Trend; verify sent commands in the Operator log."
        ],
        "statuses": [
              "Running/stopped, open/closed/moving, fault/tripped, beyond HH/LL limits, Auto/Man are icon + text; colour is never the only signal.",
              "A locked button always carries its reason in text under it: missing MEM role, MEM tag missing/not writable/wrong type, or view-only role."
        ],
        "errors": [
              "HMI-E009: equipment/model has no core template, command not in the template, target tag/value/pulse differs from the MEM binding, or a dangerous command lacks confirm — the server writes nothing.",
              "Missing MEM is not a system fault: assign signals hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint to free M/DB tags of the right type in plant/equipment.yaml."
        ],
        "limits": [
              "Commands only write MEM tags for the PLC to read; if the customer PLC program does not consume hmiStart/hmiSetpoint the machine will not react — VCS does not generate SCL to wire MEM.",
              "No custom faceplates files or vendor templates in P6.4.5; an unknown model shows HMI-E009 instead of a guessed template.",
              "Witness/instructor are view-only; trainee/engineer commands go through the journal + operator log + audit."
        ]
  },
  "hmi-diagnostics": {
      "title": "HMI diagnostic codes",
      "purpose": "Meaning of HMI-E001…E009 and HMI-W001/W002 and how to fix each.",
      "when": "When a screen/symbol/import/operator-log action reports an HMI code.",
      "steps": [
          "Read the code, message and location in the diagnostic.",
          "Fix the named object (screen, symbol, SVG, etag) and retry.",
          "Do not bypass the sanitizer: rejecting hostile SVG is correct behaviour."
      ],
      "statuses": [
          "E codes block the action; W codes are warnings to review before FAT."
      ],
      "errors": [
          "HMI-E005: SVG failed the strict sanitizer.",
          "HMI-E007: invalid workspace/symbol/operator-log request, etag conflict or missing delete confirmation.",
          "HMI-E008: invalid trend/history request (pen, query range, retention, history delete).",
          "HMI-E009: invalid faceplate request (template/MEM/confirm/role).",
          "HMI-E003: screen/symbol not found."
      ],
      "limits": [
          "Diagnostics do not replace real-rig verification; vendor symbols need real data."
      ]
  },
  "overview-training": {
      "title": "Training overview",
      "purpose": "M6.4 training map: strict YAML scenarios, action map, sim-time scoring, the modelApproved gate and practice/official sessions, the instructor station, answer-hiding trainee kiosk, checkpoints and verifiable debrief.",
      "when": "When preparing a training scenario, approving the model, or reviewing a session score.",
      "steps": [
            "Open Training in the project to see scenarios, the modelApproved banner and sessions.",
            "Read the Training engine workflow to author scenarios/action maps and understand the four rule kinds.",
            "Create practice sessions while the model is unapproved; create official sessions only after an engineer approves the model.",
            "Run the class with the Instructor station workflow: drive timeline/faults/freeze, trainee operates the raw HMI, close out with a debrief."
      ],
      "statuses": [
            "A text banner states whether the model is approved; sessions carry a practice/official label.",
            "Score/verdict/critical are text plus numbers; colour is never the only signal."
      ],
      "errors": [
            "TRN-E005: official session requested before modelApproved — create practice or have an engineer approve the model first."
      ],
      "limits": [
            "The timeline does not auto-inject exactly at due time unattended; the mirror is API state, not a screen stream; realtime PLCSIM/real classroom have not run."
      ]
},
  "training-engine": {
      "title": "Training engine — scenarios, action map, scoring",
      "purpose": "Deterministic sim-time scoring for training/scenarios/*.yaml with the training/actions.yaml action map: response (act within a deadline), sequence (correct order), avoid (forbidden action/alarm), critical (a violation fails regardless of score).",
      "when": "When authoring a training scenario, creating/scoring a session, checking replay, or when a trainee reviews their own score.",
      "steps": [
            "Declare the action map first: each verb(arg) action maps a tag write (tag+equals), an alarm ack (ackAlarm) or a faceplate command (equipment+command) — scoring uses action names, not tag names.",
            "Write the strict scenario: vi/en title, passScore, timeline (at or when+after, inject/source/message/end), scoring with a weight per rule; unknown keys are TRN-E001, undeclared actions are TRN-E002.",
            "Validate with vcs training validate <project> or the Training panel; diagnostics name the file/rule/action to fix.",
            "An engineer approves the model in training/model.yaml (modelApproved: true with approvedBy/approvedAt) before official scoring; until then a banner warns and only clearly-labelled practice sessions can be created.",
            "Create a session (instructor/engineer for a trainee, or a trainee for themselves) and the trainee operates the raw HMI/alarms and the system wires operator log/journal/alarm history into events (instructor/system may still write normalized events via the API); duplicate eventIds are dropped so replay never double-counts and direct trainee event writes via the API (including raw kinds) are refused with TRN-E007.",
            "Finish + score to seal the append-only result; use Replay hash check to re-score from stored events and compare hashes without writing a new result."
      ],
      "statuses": [
            "Rules: passed/failed/violated/pending with a machine-readable reason (response-late, sequence-out-of-order, avoid-violated…) and sim-ms response time.",
            "Critical violation: verdict fail regardless of total, e.g. 90/100 still fails and names the rule + violation simMs.",
            "Sessions: running/finished/aborted with the practice/official label sealed at creation — later model approval never upgrades an old session."
      ],
      "errors": [
            "TRN-E001: training YAML fails the strict schema (unknown key, response without within, sequence under 2 steps…).",
            "TRN-E002: duplicate scenario/rule/action id or a reference to an action not declared in actions.yaml.",
            "TRN-E003: session missing/closed, or a trainee touching another trainee's session / a witness trying to write.",
            "TRN-E004: malformed event, non-integer simMs, or tagWrite/ack/faceplate matching no action-map entry — the whole batch writes nothing.",
            "TRN-E005: official session requested while modelApproved=false, or model approval missing approvedBy/approvedAt.",
            "TRN-E006: etag mismatch writing a training file or a symlink/traversal path escaping the project — never a silent overwrite.",
            "TRN-E007: trainee direct event write via API refused — operate the real HMI/ack only, the system wires events itself; TRN-E008: instructor command could not run on the sim; TRN-E009: checkpoint/debrief hash mismatch or delete without a reason."
      ],
      "limits": [
            "Scoring uses deterministic sim time (SoftPlc/lockstep); realtime PLCSIM, real customer scenarios and real tablet/rig runs have not run in this phase.",
            "The timeline computes due times/states and the instructor triggers/defers/skips manually; it does not auto-inject exactly at due time unattended (see the Instructor station workflow).",
            "Official is a modelApproved flag plus audit, not a legal certificate/signature; results are kept indefinitely until an engineer deletes explicitly with a reason + audit.",
            "Roles: engineer/instructor manage scenarios and scoring, only an engineer approves the model/deletes sessions, trainees see only their own sessions/scores, witnesses view."
      ]
},
  "training-instructor": {
      "title": "Instructor station, trainee kiosk and debrief",
      "purpose": "The instructor drives a running session (timeline, fault injection, freeze, messages, checkpoints, read-only HMI mirror); the trainee only operates the raw HMI/alarms inside a kiosk-locked shell and never sees expect/forbid/critical answers; the HTML debrief is generated from the sealed result with append-only comments and hash verification.",
      "when": "When running an instructor-led training session, while a trainee is in session, or when reviewing/verifying the debrief afterwards.",
      "steps": [
            "Create a session for the trainee and open its detail: the live score updates from events the system wires automatically (operator log, journal, alarm history) in sim time.",
            "In the instructor station: trigger/defer 60s/skip each timeline item, inject an equipment/fault or clear by faultId, set a source tag, freeze/unfreeze the sim, message the trainee — every command goes through journal + audit and is deduplicated by commandId.",
            "Load the HMI mirror to see the most recent screen, recent actions and sim/tag/alarm state of the trainee (read-only, no writes from the mirror).",
            "Create a checkpoint to keep a milestone: hashed sim snapshot + scenario + events, append-only; restoring creates a new branch session linked to the original without rewriting history; verify the hash before trusting a checkpoint.",
            "The trainee operates HMI screens/alarm list as in real operation (ack allowed inside their own session); the shell locks to Training/HMI/Alarms/Help of the project and unlocks when the session finishes or is aborted.",
            "Finish the session to seal the score, add instructor comments (append-only), generate the HTML debrief, view/download it and verify to recompute score/hashes from stored events."
      ],
      "statuses": [
            "Each timeline item: pending/due/deferred/triggered/skipped with the effective due sim ms after deferrals.",
            "A frozen sim is labelled in text; unfreeze while not frozen is refused instead of starting the sim silently.",
            "The trainee debrief is redacted (no critical/answers) but still carries comments; the full copy is engineer/instructor/witness only.",
            "Deleting checkpoints/debriefs is engineer-only with a required reason + audit; comments cannot be edited or deleted."
      ],
      "errors": [
            "TRN-E007: a trainee tried to write events directly via the API — operate the real HMI/faceplate/alarm ack only, the system wires events itself.",
            "TRN-E008: an instructor command could not execute on the sim (bad equipment/fault/tag, already-decided timeline item, reused commandId with different payload) — no phantom command is recorded.",
            "TRN-E009: checkpoint/debrief hash mismatch, debrief requested before the session finished, or delete without a reason — re-verify from stored events/sealed result."
      ],
      "limits": [
            "The timeline does not auto-inject exactly at the due time unattended: the instructor triggers manually (due times and states are still computed and shown).",
            "The mirror is API state plus most-recent screen/actions, not a pixel stream of the trainee screen; with several trainees on one sim, alarms wire into every running session.",
            "Realtime PLCSIM, cooler and real classroom/rig runs have not run; a debrief is not a legal certificate."
      ]
},
  "training-diagnostics": {
      "title": "Training diagnostic codes (TRN)",
      "purpose": "Meaning of TRN-E001…E009 and how to handle each when authoring scenarios, creating sessions or scoring.",
      "when": "When the training panel/CLI/API reports a TRN-coded error.",
      "steps": [
            "Read the code + message + named file/rule/action.",
            "Fix that definition under training/ and validate again (vcs training validate).",
            "On etag mismatch reload the snapshot for the current etag; never overwrite silently."
      ],
      "statuses": [
            "Every TRN-E code blocks the operation and writes nothing partially (a bad event batch writes no items)."
      ],
      "errors": [
            "TRN-E001 strict schema; TRN-E002 reference/duplicate; TRN-E003 session/session rights; TRN-E004 event/action map; TRN-E005 modelApproved; TRN-E006 etag/path; TRN-E007 trainee direct event write; TRN-E008 instructor command/sim; TRN-E009 checkpoint/debrief hash/delete."
      ],
      "limits": [
            "Diagnostics do not replace process-engineer model approval or validating scenarios on a real rig."
      ]
},
  "overview-libraries": {
    "title": "Libraries overview — reusable data packs across projects",
    "purpose": "Library Manager map: 8 built-in packs (equipment, scenarios, sequences, HMI, reports, training, process-kit, synthetic core-twin), shared workspace packs and project-local packs; enable per project via packs.lock.yaml pinning version + hash.",
    "when": "When reusing templates/symbols/faceplates/scenarios across projects instead of copying by hand, or checking which packs a project pins.",
    "steps": [
      "Open the project Libraries screen under Design & data in the left menu: Available (built-in) lists the 8 core packs including core-twin@1.0.0 (synthetic twin scene, 2 sha256-pinned GLBs + 8 read-only behaviors), Installed lists workspace/project packs and pinned built-ins.",
      "Open Details to inspect the manifest, files + checksums, source, priority and same-id copies in other sources.",
      "An engineer enables a pack for the project; packs.lock.yaml records source + version + hash so the exact copy is reproducible.",
      "Install a new pack from zip/folder, create a pack from the project, or upgrade with diff/impact preview via the dedicated workflow."
    ],
    "statuses": [
      "Priority is project > workspace > built-in; duplicate ids across sources raise PCK-W002 and the lower-source copy is shadowed, never silently used.",
      "Enabled/disabled follow the lock pin; lock hash mismatch and missing pinned copy are explicit states — the system never falls back to another source silently."
    ],
    "errors": [
      "PCK-W002: duplicate pack id across sources — check the effective copy in the status column and same-id copies in Details.",
      "PCK-W003/PCK-E007: pinned copy missing or hash mismatch — restore the exact copy, explicitly re-enable, or remove from lock."
    ],
    "limits": [
      "No PKI signature yet: SHA256SUMS + lock hash are the only integrity anchor (PCK-W001) — install only from trusted sources; editing pack and lock together is indistinguishable.",
      "No online marketplace or network download; domain consumers (scenario/faceplate/report/training) still use current core definitions, wiring them to pack content is a later domain phase."
    ]
  },
  "libraries": {
    "title": "Library Manager — install, enable/disable and inspect packs per project",
    "purpose": "Project pack administration: three-source list with status/priority, manifest/file/checksum detail, install from zip or workspace-relative folder, enable/disable/remove from lock.",
    "when": "When installing a pack for the workspace/project, enabling a pack for the current project, or handling duplicate-id/hash-mismatch/missing-pin warnings.",
    "steps": [
      "Pick the Installed or Available (built-in) tab; search by id/title/content kind when the list is long.",
      "Open Details: check manifest, provides/requires, files with per-file SHA-256, pack.yaml/SHA256SUMS hashes and the current lock pin.",
      "Install (engineer): choose a zip file or type a folder relative to workspace/project, pick workspace libraries (shared) or project packs/ (local), then Install.",
      "Enable the effective copy for the project; disable keeps the pin as disabled; remove from lock only drops the pin and never deletes workspace files.",
      "Preview text content (YAML/JSON/SVG/MD) in Details to inspect templates before enabling."
    ],
    "statuses": [
      "Available: not pinned; Enabled/Disabled: per packs.lock.yaml; Shadowed: lower-source copy of a duplicate id; Invalid: on-disk pack failed validation, with PCK codes in Details.",
      "Lock hash mismatch: pack content differs from the pin and is not silently used; explicit re-enable updates the pin. Missing pinned copy: the exact pinned source/version is gone.",
      "Trainees only see enabled packs in reduced form; witness/instructor view everything but cannot write; engineers administer. The server enforces roles; hidden buttons are only a hint.",
      "core-twin is not usable by the twin until enabled: a pack:core-twin/... model ref fails TWN-E006 and trainees do not see the pack; enabling makes it usable for the project, disabling blocks it again. SAMPLE_* tags in the sample must be remapped per project; the synthetic fixture is not the X-011 field model."
    ],
    "errors": [
      "PCK-E001/E002: pack.yaml/lock violates the strict schema or content does not match provides — fix manifest/globs and reinstall.",
      "PCK-E003: SHA256SUMS missing/extra/checksum mismatch — repackage from a clean source, never hand-edit checksums to match unknown files.",
      "PCK-E004/E005: executable/unknown extension or bad magic/SVG (script/handler/external refs rejected) — data packs only: YAML/JSON/SVG/images/GLB/docs.",
      "PCK-E008: install target already exists with different content — bump the version or upgrade with preview; nothing is silently overwritten.",
      "PCK-E009: a requires dependency is missing or outside the version range — install the dependency first, then enable again.",
      "PCK-E010: unreadable zip/folder, path traversal/ADS/Windows reserved name, duplicate entry, zip-bomb or unexecutable operation — the message names the exact object.",
      "SIG-E001…E015/SIG-W002: signal contract/role registry/binding/scaling — see tutorial Appendix B, never silently clamp.",
      "LIB-E001…E010: element schema/role/pivot/coupling/GLB/provenance — see tutorial Appendix B, elements carry roles only."
    ],
    "limits": [
      "Safety caps: zip ≤64 MiB, total content ≤256 MiB, single file ≤64 MiB, ≤2000 files, compression ratio ≤100:1; SVG ≤512 KiB through the strict sanitizer.",
      "No PKI (PCK-W001) and no marketplace: hashes prove files match SHA256SUMS/lock, not who packaged them.",
      "Workspace packs are not physically deleted from the UI, to avoid removing copies other projects pin; cleaning libraries/ is disk administration outside the app."
    ]
  },
  "libraries-workflow": {
    "title": "Workflow: create a pack from a project and upgrade with preview",
    "purpose": "Package project definitions into a reusable pack zip (pack.yaml + SHA256SUMS) and upgrade an in-use pack through manifest/file diff + impact analysis before an atomic apply.",
    "when": "When a project has templates/symbols/scenarios worth reusing elsewhere, or a new pack version must replace the pinned one.",
    "steps": [
      "Create (engineer): enter id, version x.y.z, vi/en titles; load project files and tick the definition files to package.",
      "Create + download zip: the server hard-excludes secrets/.vcs/.git/fixtures-real/node_modules, scans text for secret patterns and rejects with file + pattern kind (never printing the secret value).",
      "Verify the new zip with vcs packs validate <zip> or install it into the workspace and inspect details/checksums before internal release.",
      "Upgrade: open Details of the in-use pack, choose the new zip, Preview upgrade to see manifest diff, added/removed/changed files and which project definitions reference the pack id/content ids.",
      "Apply only when diff/impact match expectations; apply is bound to the previewed hash, swapping the file after preview is blocked and needs a new preview.",
      "After applying, verify enabled status + new lock version/hash pin; the old workspace copy stays for other projects pinning it."
    ],
    "statuses": [
      "Preview changes nothing on disk; a successful apply updates the pack folder + packs.lock.yaml and writes a packs.upgrade audit entry.",
      "Upgrading a built-in installs the new copy into workspace libraries to shadow the built-in by priority; removing the lock pin plus deleting the workspace copy outside the app returns to built-in."
    ],
    "errors": [
      "PCK-E006: a selected file contains a secret or is on a forbidden path — unselect it; never package keys/tokens.",
      "PCK-E008: the target version already exists in libraries with different content than previewed — bump the pack version instead of overwriting.",
      "PCK-E010: no preview yet or apply hash differs from the previewed copy — preview the exact file to apply again.",
      "PCK-E003: new zip checksum mismatch — repackage from source; do not apply a hand-edited copy."
    ],
    "limits": [
      "Create infers provides from folders/extensions; for an official pack, review the manifest inside the zip and re-validate with the CLI.",
      "Impact analysis matches token references in project definition text files; indirect references via variables/macros may not show — still run the project tests/gate after upgrading.",
      "No PKI: preview/diff is the reviewer's gate, not a packager signature."
    ]
  },
  "overview-process": {
      "title": "Model Studio + Process Kit + Equipment DSL overview",
      "purpose": "P6.5.3 process-modelling map: Model Studio canvas editing the deterministic plant/process.yaml block graph (23 process-kit catalog blocks), read-only shadow beside the sim, historian CSV RMSE comparison, step-test/probe, and data-only equipment model DSL in packs with golden timelines checked on install/enable.",
      "when": "When you need process response simulation (bed level, underpressure, mixed temperature, transport delay…) to check control logic before commissioning, or to package reusable equipment models across projects.",
      "steps": [
          "Open Model → Process (/p/:p/model/process): not-modelApproved banner, Model Studio canvas, shadow/historian panels, block/port/params/unit table, outputs/links and PRC-* diagnostics.",
          "With no plant/process.yaml the current simulation is unchanged; an engineer creates a starter graph on the canvas and saves by etag, or writes via file/API/CLI. Instructor/witness see the canvas read-only; trainees cannot open the screen/API.",
          "Canvas: drag/drop or click catalog blocks, click an output port then an input port to connect (known unit mismatches are refused immediately), edit params/units/outputs/inputs, delete/duplicate, undo/redo and auto-layout; Validate then Save so the server checks PRC-E010/E011/E012 and writes atomically by etag.",
          "Shadow: declare shadow.inputs bindings from tags/equipment observables, alarms/trend and link suggestions in process.yaml; run the sim to see probes/outputs/link suggestions/trend/alarm suggestions — shadow never writes back to devices/tags/journal.",
          "Historian: paste/load CSV, map the time column (s/ms/ISO with offset) plus column→input and column→probe/output with units, compare for RMSE/MAE/max error/bias and an overlaid CSV–model chart, download HTML/JSON/CSV and record an engineer manual review in audit.",
          "Run step-tests with constant/step inputs plus probes; in the Equipment DSL panel use Run golden to check timeline + hash. Every result remains not modelApproved."
      ],
      "statuses": [
          "Not modelApproved (PRC-W001) is the default state of every graph/shadow/historian/DSL in P6.5.3 — results are reference/practice only, never FAT/official-training evidence.",
          "Stateful blocks (lag, integrator, DeadTime…) break algebraic loops; a pure algebraic loop is blocked with PRC-E010 naming the cycle.",
          "Engineers edit/save the canvas and record historian manual reviews; instructor/witness view canvas/shadow/historian and run step-test/compare/golden but cannot edit/save/review or see golden expected values; trainees get 403 with no menu/API.",
          "Shadow absent/disabled/running/isolated state is separate from sim snapshots; shadow errors/NaN/DoS are isolated as PRC-W004 while the main sim keeps running and no-shadow baselines stay unchanged."
      ],
      "errors": [
          "PRC-E010: algebraic loop — insert a stateful block (FirstOrderLag/DeadTime/Integrator) into the loop or remove the feedback link.",
          "PRC-E011: missing/mismatched units — declare output units and check Sum/Mixer/Switch/TemperatureMix unit pairs.",
          "PRC-W002: external @EQ.obs inputs must be supplied for step-test/CLI; with shadow/historian enabled they need a binding/mapping, never a silent 0 default.",
          "PRC-E012: shadow binding/link EQ.role target or tag/observable source does not exist or has the wrong kind — fix equipment/role/tag/observable names against the project catalog.",
          "PRC-E013: invalid historian CSV/mapping — check duplicate headers, strictly increasing time, finite mapped cells, non-duplicated columns/targets and the 8 MiB/200,000-row/64-column/4,096-char-cell caps.",
          "PRC-W004: shadow isolated by binding/NaN/missing value/work cap — the main sim does not crash; fix the graph/binding for a new etag or reset the sim."
      ],
      "limits": [
          "Shadow runs beside the sim but links are read-only suggestions; there are no real device/tag write links, no modelApproved and no FAT/official-training evidence.",
          "Block parameters (k, tau, effectiveness…) need field calibration + process-engineer modelApproved sign-off in a later phase.",
          "Synthetic historian fixtures only verify the mechanism; real field historian data is still pending X-010, so a good fixture RMSE does not prove field correctness. Automatic calibration that edits params belongs to a later phase."
      ]
  },
  "process": {
      "title": "Process screen: Model Studio, shadow, historian, step-test and golden",
      "purpose": "Edit plant/process.yaml in the Model Studio canvas (engineer; instructor/witness read-only), watch read-only shadow beside the sim, compare historian CSV, review block/output/link/input tables, run deterministic step-tests and equipment DSL goldens.",
      "when": "When building/editing a process graph, observing a shadow model beside the sim without write-back, comparing historian CSV, trying a step response, or checking an equipment DSL against its locked golden timeline.",
      "steps": [
          "Read the not-modelApproved banner and PRC-* diagnostics before trusting any number.",
          "Canvas: drag/drop or click process-kit palette blocks; drag a block header to set layout; click an output port then an input port to connect — a known unit mismatch shows an error and does not connect, while unknown units are decided by the server on Validate/Save.",
          "Selected-block inspector: edit catalog params ($global param, 4s duration, Lookup1D table/StateMachine states JSON, Expr), declared output unit and port source block.output/input:name/@EQ.obs/constant or disconnect; add/remove outputs (unit required) and declared inputs; delete/duplicate blocks, undo/redo and layered auto-layout.",
          "Validate writes nothing; Save sends deterministically serialized YAML with the etag — the server validates before an atomic write, returns 409 if the file changed elsewhere and 422 for PRC-E010 algebraic loops/PRC-E011 units/PRC-E012 bindings. With no file, an engineer saves the starter graph to create process.yaml.",
          "Shadow: run/step the sim, then read absent/disabled/running/isolated state, probes/outputs, scaled link suggestions, hysteresis alarm suggestions, SVG trend and diagnostics. Link values are never written to devices/tags/journal.",
          "Historian: paste/load CSV (8 MiB core cap), choose the time column + s/ms/ISO, map column→input and column→probe/output with units (name-based suggestions), then Compare; read RMSE/MAE/max/bias/n, the overlaid chart and injection-safe HTML/JSON/CSV downloads. An engineer note records a manual-review audit entry; review never sets modelApproved or edits params.",
          "Step-test: enter duration, step ms, seed; one input per line as name=value (external inputs as EQ.obs without @); optionally a step-change time + post-step values for inputs that already have an initial value.",
          "Tick probe blocks and Run step-test: sample table (first 50 rows), output/probe charts and run diagnostics (PRC-W001 always present).",
          "Equipment DSL: Run golden per model; PASS/FAIL with check/mismatch counts (witnesses do not see expected/actual detail)."
      ],
      "statuses": [
          "Same graph + inputs + seed gives the same result (noise is deterministic per seed + blockId); changing the seed changes the noise sequence.",
          "Returned samples carry a stride when downsampled — displayed sample step = stride × stepMs, stated on the result.",
          "Missing process.yaml/shadow is not an error: the starter canvas is only an unsaved draft, shadow is absent, the legacy simulation is unchanged and baseline hashes stay 3/3 unchanged.",
          "Shadow state is separate from snapshots: restore/reset starts a new shadow axis; trend is a sim-time ring buffer and catch-up drops are counted as droppedSteps instead of slowing the sim.",
          "Historian replays the saved graph and linearly interpolates the model at CSV timestamps; DTO samples are downsampled to at most 2,000/probe with stride, while metrics use every valid timestamp."
      ],
      "errors": [
          "PRC-E002: dangling reference/missing run input — supply every declared + @EQ.obs input; there is no silent 0 default.",
          "PRC-E005: NaN/Infinity/overflow during a run names the block/step and stops — check params (division, power, integration) and extreme inputs.",
          "PRC-E006: DoS caps on blocks/steps/duration exceeded — shorten the duration or raise stepMs; caps protect the shared server.",
          "PRC-E007/PRC-E009: DSL golden hash/timeline mismatch or missing golden — the pack is blocked on install/enable; repackage from reviewed source.",
          "PRC-E012/PRC-W004: invalid shadow binding/link or isolated shadow — read the diagnostic naming the binding/target, fix process.yaml/catalog and save a new etag; never silence it by hand-writing a suggested value into a tag.",
          "PRC-E013: invalid historian CSV/mapping — fix headers/increasing time/duplicate columns/NaN/units/caps; unmapped columns are not number-parsed, formula cells never execute and exports are CSV-injection safe."
      ],
      "limits": [
          "Only engineers edit/save the canvas and record historian manual reviews; instructor/witness are canvas read-only but may validate/step-test/historian-compare/run goldens under server permissions. Trainees see no screen/shadow/historian and APIs return 403.",
          "Step-test/shadow/historian write no devices/tags/journal/FAT/training; links only produce suggestions and modelApproved stays false. Synthetic historian fixtures do not replace field data X-010.",
          "HeatExchanger assumes equal heat-capacity rates and PowerLawResistance bed is a dimensionless resistance factor — simple models needing calibration."
      ]
  },
  "process-workflow": {
      "title": "Workflow: Model Studio, shadow, historian, equipment DSL, calibrate",
      "purpose": "How to create reusable process graphs: build on the canvas or in strict YAML, validate/save by etag, hand-check one point, enable read-only shadow, compare historian CSV with manual review, package equipment DSL + golden, and calibrate in the field before modelApproved.",
      "when": "When starting a process model for a new project, adding an equipment model to a shared pack, or preparing calibration data with the process engineer.",
      "steps": [
          "Build on the Model Studio canvas or write plant/process.yaml: kind processGraph, stepMs/seed, declared inputs with units/defaults, wired blocks, outputs with units, EQ.role links if needed and layout.blocks canvas coordinates; global $name params and 500ms|4s|2m durations work for time params. Canvas serialization preserves $param/duration/shadow/layout with fixed field order.",
          "Use canvas Validate, vcs process validate <project> (exit 0/2/3) or POST /api/v1/process/validate; fix every PRC-E010 algebraic loop, PRC-E011 unit issue and PRC-E012 binding before Save. Save is atomic by etag — on 409 reload, review the difference manually and edit the new copy instead of blindly overwriting.",
          "Hand-compute one checkpoint (e.g. a first-order lag reaches 63.2% of a step after 1 tau) and compare with vcs process run --until 5s --input name=value / the UI step-test.",
          "Equipment DSL: write equipment-models/<model>.yaml with kind equipmentModelDsl (roles/params/state/faults/observables/transitions/equations) plus a hand-computed/code-compared golden timeline and canonical hash; check with vcs process golden <file|pack>.",
          "Package the DSL into a pack (provides equipmentModels) via Library Manager/CLI packs; the validator runs the golden on install/enable — failure blocks, never edit expect just to go green.",
          "Enable shadow: add shadow.enabled/stepMs, shadow.inputs bindings for declared/@EQ.obs inputs from tags or equipment observables with unit/scale/offset, alarms target/op/threshold/hysteresis and trend.probe/maxPoints. Every input without a default needs a binding; link EQ.role targets must exist and match known role units. Run the sim and verify probes/trend/alarm/link suggestions plus that target tags do not change because of shadow.",
          "Compare historian data: prepare strictly increasing CSV time (s/ms or ISO with mandatory offset/Z), map column→input/probe with units and no reused columns; read RMSE/MAE/max-at/bias and the overlaid chart, download HTML/JSON/CSV. Engineer manual review audits the CSV hash + note + summary; it never sets modelApproved or edits params.",
          "Calibrate: record parameter sources (datasheet/field measurement/estimate), compare model response with real data, and only propose modelApproved when the process engineer signs off at a separate gate."
      ],
      "statuses": [
          "The golden hash locks model + expect together: hand-editing either without updating the hash yields PRC-E007 on install/enable/golden run.",
          "Descriptive catalog files with kind equipmentModel (P6.5.1) do not execute and need no golden; only kind equipmentModelDsl runs.",
          "Sample motor/valve DSLs are timeline-compared against the code models but do not replace the 9 plant models in simulation yet.",
          "Shadow is a transient gateways-phase component with its own engine accumulating sim dt by shadow.stepMs; catch-up/work caps and PRC-W004 isolation protect the main sim and its state stays out of snapshots.",
          "Historian is a pure replay of the saved graph; the self-contained HTML report is fully escaped, CSV export is formula-injection safe and JSON keeps metrics/hash/modelApproved=false."
      ],
      "errors": [
          "PRC-E001: strict YAML/schema — unknown keys, aliases/anchors/custom tags, duplicate keys and .nan/.inf are rejected; check field spelling.",
          "PRC-E003/PRC-E004: params out of range or impure Expr/StateMachine expressions (history/eng/@ALM forbidden) — move stateful logic into StateMachine blocks/DSL transitions.",
          "PRC-E008: DSL semantic errors (output role without expr, duplicate variables, set on non-state, wrong expr type) — fix the definition, do not loosen the validator.",
          "PRC-E012: shadow binding/link target missing, wrong kind or unit-mismatched — check tags, equipment observables/roles and units in the project catalog; legacy links-only graphs without shadow keep P6.5.2 behaviour.",
          "PRC-E013: historian CSV over caps, duplicate/empty headers, ragged columns, blank mid-file rows, broken quotes, duplicate/backwards time, ISO without offset, mapped NaN or duplicate/missing mapping — fix data/mapping, do not loosen the parser."
      ],
      "limits": [
          "No pack PKI yet: golden hash + SHA256SUMS + lock edited together still pass — install packs only from trusted sources (PCK-W001).",
          "Code-model fault injection params (stuckAtPos pct, slowTravel factor) are expressed as DSL params or freeze-at-current-position — document the limit in the pack README.",
          "An uncalibrated model is not FAT/official-training material even when its golden passes, shadow runs or historian RMSE is low; golden only proves DSL/timeline match and shadow/historian only prove mechanism + comparison. Real field historian X-010, a real plant/cooler and large-graph rig load are still NOT RUN; automatic calibration and modelApproved belong to later phases."
      ]
  },
  "overview-twin": {
    "title": "3D Twin read-only overview",
    "purpose": "P6.6.1–P6.6.4 twin feature map: a multi-instance scene of self-contained GLBs (project twin/models/ or an enabled pack, per-instance transform + sha256 pin), a mapping editor assigning node-to-equipment/tag/alarm with name suggestions that only save after explicit user confirmation, shared twin↔Watch/faceplate-HMI selection, node/instance isolate/hide, per-project camera bookmarks, two-point distance measuring by scene scale, all 8 read-only behaviors rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot computed deterministically from sim time/tags/alarms (tag rotate integrates effective-speed history; P6.6.4 adds a Bool enableTag gating constant/tag rotate and scaleDegPerSecPerUnit multiplying the tag value — e.g. % × 3.6), draft rotate behavior suggestions by equipment role (runFb/speedFb, written only after user approval), the synthetic Blender-built crusher-sequence line model, and the synthetic core-twin sample pack. The twin is strictly read-only (TWN-W001): no device control and no tag/journal/operator-log writes from twin/behavior/mapping/selection/isolate/bookmark/measure screen or API.",
    "when": "When you need spatial equipment-state observation beside the 2D HMI, location-orientation training, or binding review on a model before commissioning.",
    "steps": [
      "Open 3D Twin under Control & simulation in the left menu (/p/:p/twin/viewer, /mapping, /behaviors — same screen): read-only/synthetic banner, multi-instance canvas + node list + detail/mapping/behaviors panels + TWN-* diagnostics + twin.yaml editor for engineers.",
      "With no twin/twin.yaml the simulation is unchanged, the Three.js chunk is not loaded, and the screen says so explicitly; an engineer creates twin.yaml plus a self-contained GLB under twin/models/ or a pack:<id>/<path>.glb reference, then Validates/Saves with etag.",
      "Drag to orbit, scroll to zoom, right-drag to pan; hover for a value tooltip, click a node on canvas/list to select it, use Open faceplate for the existing HMI mechanism (its own confirm + audit).",
      "View-interaction panel: shared selection shows source twin/watch/faceplate + node/equipment/tag; Isolate node/instance, Hide node and Show all only change display; an engineer saves camera + selection/isolate/hide bookmarks (atomic etag + audit), every role applies readable bookmarks; measure by typing x,y,z points, using the selected node position, or enabling click-measure on canvas, with results by scene.measure.metersPerUnit.",
      "Quick trial: enable core-twin in Libraries, point an instance at pack:core-twin/twin/models/sample-motor.glb or sample-pump.glb with the pack sha256 pin, then remap SAMPLE_* equipment/tags/alarms to the project catalog — before enabling, the ref fails TWN-E006, never silently used.",
      "No WebGL/context lost/model error: the 2D list fallback (TWN-W003) keeps state/values/click-to-faceplate; Show list/Show 3D switches manually any time."
    ],
    "statuses": [
      "Node colours: run green, stop grey, fault red (active alarm), warn yellow (cleared-unack), unknown pale blue (no value yet/numeric tag without stateRule), unbound pale grey, always with a state word — never colour alone.",
      "Every role can view the twin; internal nodes/notes reach only engineer/instructor via the server DTO, witness/trainee are filtered server-side and in Problems. GLB geometry is a shared asset: internal hides binding/notes, not shapes/node names in the file — split the model to hide those.",
      "Measured FPS + auto quality are shown: low FPS steps pixelRatio/shadows down high/medium/low with hysteresis so weak machines stay usable.",
      "The motor-interlock fixture is a synthetic/procedural 96-triangle-per-instance GLB in a 2-instance scene (192 drawn triangles total); the real field model X-011 is not available, so no geometric/positional fidelity is claimed.",
      "Mapping: name suggestions only fill the draft, Validate checks target/unit/type (TWN-E005), preview shows colour/tooltip, and only tick-confirm + save-etag writes twin.yaml (audit twin.mapping.write); engineers edit, instructor/witness view, trainee sees no catalog/internal mapping.",
      "All 8 behaviors: rotate (constant or tag °/s integrated piecewise over history, panel shows angle + accumulated total), valve by numeric range, tankLevel scaleY, alarmBlink by alarm/Bool tag, translate metre offset by axis/tag range, visibility show/hide by Bool tag/alarm (behavior-hidden wins over isolate), label template with exactly one {value} as plain text, hotspot text/colour while alarm/tag is active — same history + sim time + tags give the same transform/colour/label; same node+property conflicts are rejected TWN-E008 and bad runtime inputs are isolated TWN-W004 without crashing the scene.",
      "P6.6.4 rotate: enableTag (Bool tag) gates both constant and tag rotate — off means effective speed 0 and the angle holds, a broken/missing/wrong-type enableTag isolates with TWN-W004 instead of guessing rotation; scaleDegPerSecPerUnit only goes with a tag, non-zero, |scale| ≤ 3600 (negative reverses), and the ±3600 °/s cap applies after scaling; tag values fed to behaviors are engineering values in the declared unit (raw→eng via tag scaling at the display boundary). History samples record effective speed (scaled + enable-gated) so on/off transitions cut samples at the right moment; constant rotate with enableTag also integrates history, and without history the angle is the phase + TWN-W005.",
      "Internal bookmarks or bookmarks containing internal refs are filtered out entirely server-side for witness/trainee (name/camera/refs never leak); a broken bookmark gives lower roles only a generic TWN-E009. Selection/isolate/measure derive from the role-filtered DTO, so there is no separate endpoint carrying internal nodes."
    ],
    "errors": [
      "TWN-E005: equipment/tag/alarm binding target missing, unit mismatch, or modelNode absent/duplicated in the GLB — fix twin.yaml against the project catalog; errors surface in Problems, never silently.",
      "TWN-W002: unbound node not declared decorative — bind equipment/tag/alarm or declare decorative: true.",
      "TWN-E002/E003/E004: GLB external ref/hostile data URI, broken structure/accessor/NaN vertex/index out of count/lying min-max, unsupported extension (Draco/meshopt/KTX2), or hard-budget excess — re-export a self-contained GLB within budget.",
      "TWN-E006: model reference escapes twin/pack scope or file missing — check twin/models/*.glb or pack:<id>/<path>.glb of an enabled pack.",
      "TWN-E007: invalid multi-model scene (both model+models, duplicate instance, node missing modelInstance with several instances, sha256 pin mismatch after pack winner/hash change) — fix the declaration or deliberately update the pin; pin-mismatched bytes are never served.",
      "TWN-E008/W004: invalid behavior declaration/target/type/unit/conflict is blocked on save; missing/NaN/over-cap runtime tag inputs isolate that one behavior while the rest of the scene keeps running.",
      "TWN-E009: invalid bookmark/measure — bookmark ref to a missing node/instance, internal ref without internal: true, broken etag/bookmarks.yaml, or NaN/Infinity/over-cap measure point or scene.measure scale ≤0/over cap; fix per the message, no fake distance/bookmark is shown.",
      "TWN-W005: tag rotate has no history before the first speed sample — that span counts as zero speed and the angle integrates only from the first sample, never guessing the past; opening the screen mid-run shows this warning."
    ],
    "limits": [
      "The twin observes simulation; it is not FAT evidence. Correct colours do not prove field model/position/binding correctness — real equipment/tag verification is still required.",
      "Hard budgets are scene TOTALS (every instance + clones + procedural): GLB bytes ≤50 MiB, drawn triangles ≤1,000,000, primitives ≤5000, textures ≤64, accessor bytes ≤50 MiB, instances ≤256, twin nodes ≤2000, behaviors ≤500; 1000 instances are blocked explicitly. The ≥30 FPS at ≤1M triangles target on an integrated-GPU laptop is not yet measured on a real GPU (headless swiftshader is no substitute).",
      "No drag-drop transform gizmo/pivot, section view, GLB animation or multi-user selection sync yet; mapping is pick/search/suggest + confirm. Rotate integrates the web-observed speed history: the server journal/recording does not yet supply full history when opening late (TWN-W005), and bad-tag spans count as zero speed + TWN-W004."
    ]
  },
  "twin": {
    "title": "3D Twin screen: multi-model canvas, shared selection/isolate/bookmarks/measure, mapping editor, 8 behaviors, faceplate, twin.yaml editor",
    "purpose": "Observe the multi-instance scene coloured by tags (WS tags, 100 ms coalescing) and alarm snapshot (2 s poll), select nodes in sync with Watch/faceplate-HMI, isolate/hide nodes/instances, save/apply camera bookmarks, measure two points by scene scale, assign mapping via search/suggestions + preview + Validate + confirm + save-etag, watch all 8 behaviors rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot (tag rotate integrates history + accumulated total), open the faceplate, and let engineers edit twin.yaml/bookmarks via atomic etag + audit.",
    "when": "During operation/training when state-by-location matters, when checking node bindings after editing twin.yaml, or on a no-WebGL machine that still needs the state list.",
    "steps": [
      "Read the TWN-W001/synthetic banner and TWN-* diagnostics before trusting node colours; model stats show triangles/textures/estimated draw calls/FPS/quality.",
      "Canvas: orbit, zoom, pan; hover tooltip shows node name + state + tag = value + note (plain text, XSS-escaped); click selects with an orange outline and updates the detail panel.",
      "The node list is always beside/below the canvas: colour dot + state word + tag = value + binding; click a node name to select even in fallback, Open faceplate in the panel operates the device via the existing HMI.",
      "Engineer: edit YAML, Validate for diagnostics without writing, Save (etag) for server schema + GLB + binding checks then atomic write; 409 means the file changed elsewhere — reload and diff, 422 means TWN-* errors remain and the old file is untouched.",
      "Mapping editor: pick a node on canvas/list, click a name suggestion to fill the draft only (never auto-assign), search/select equipment/tag/alarm, check colour/tooltip preview, Validate unit/type immediately (TWN-E005), tick confirm, then Save mapping (etag) — 409 conflict, 422 invalid, old file untouched; YAML comments outside the node are preserved.",
      "Draft behavior suggestion panel (below the behaviors panel, selected node): suggestions come from the bound equipment model + roles — motor_dol/conveyor with runFb → constant display-speed rotate (conveyor 360, motor 540 °/s) + enableTag=runFb; motor_vfd with speedFb → tag rotate + scale by unit (% → 3.6; other/unknown unit scale 1 with a note). Edit speed/scale, tick confirm, Apply writes twin.yaml with etag + audit twin.behavior.write; instructors/witnesses only view suggestions, trainees never see the panel. Suggestions never auto-write.",
      "The behaviors panel shows simTime + each behavior (rotate angle + accumulated total, translate metre offset, visibility shown/hidden, label/hotspot plain text, scaleY/blink/TWN-W004/TWN-W005); transforms/labels apply on canvas and stay readable in list fallback.",
      "View-interaction panel: the Shared selection line names the source twin/watch/faceplate; selecting a twin node highlights the Watch tag row, selecting a Watch tag or opening a faceplate makes the twin pick the tag-matching node first, then equipment. Isolate selected node/Hide selected node/Show all and the Isolate instance select only change canvas + list badges, and fallback can always restore; a behavior-hidden node does not reappear via isolate.",
      "Bookmarks: an engineer enters a name, ticks internal if needed (a selected internal node forces internal), and Save current bookmark writes twin/bookmarks.yaml with atomic etag + audit; Apply restores camera + selection/isolate/hide/instance, skipping refs absent from the current role DTO; Delete is engineer-only. An etag conflict (409) reloads the server list instead of silently overwriting; witness/trainee never receive internal bookmarks from the server.",
      "Measure: type Point A/B as x, y, z, click Selected node → A/B, or tick Click-measure mode and click two canvas points; read the 1 = metersPerUnit + unit scale and the result in metres + scene units. Bad point/scale shows TWN-E009 in place, never a fake number. Roles: engineer edits mapping/YAML/bookmarks, instructor views/applies including internal but cannot edit, witness/trainee view/apply non-internal only and see no catalog/internal mapping."
    ],
    "statuses": [
      "Active alarm overrides tag colour to fault, cleared-unack to warn; Bool TRUE=run/FALSE=stop; numeric tags need a stateRule for run/stop, otherwise honest unknown.",
      "Repeated (instance, modelNode)/procedural nodes are instanced/cloned within the correct instance (duplicate node names across models never mix); stats show each instance plus total triangles/primitives/draw calls/FPS. Internal nodes/instances/behaviors are server-filtered for witness/trainee including diagnostics/Problems.",
      "Closing the screen/switching project disposes geometry/material/texture/context; context loss switches to the list fallback with a reason, never a blank screen.",
      "Alarm snapshot load failure shows a stale-alarm-colour warning while tags stay live over WS — the screen never freezes silently.",
      "Label/hotspot are plain text in list/panel/canvas sprite (fillText): markup such as <script> shows verbatim as characters and never runs as HTML; hotspot wins the sprite over label on the same node while the panel shows both. Hidden/isolated/behavior-hidden nodes cannot be picked/hovered on canvas but keep a list row + badge for recovery."
    ],
    "errors": [
      "TWN-E001: twin.yaml strict-schema/hostile-YAML failure (alias, duplicate key, __proto__, NaN/Infinity, duplicate node id) — fix per the diagnostic location/field.",
      "TWN-E005/TWN-W002: bad binding target/unit/modelNode or unbound node — shown in screen diagnostics + Problems; the node stays listed, never vanishes silently.",
      "TWN-W003: list fallback from no WebGL/context lost/model render error/forced list — read the attached reason, retry Show 3D on another machine/browser.",
      "Save etag/mapping 409/422: never overwrite blindly; reload the new version or fix all TWN-* errors, then save again. Without tick-confirm the Save mapping button is locked and the API returns 422 — suggestions never save themselves.",
      "TWN-E007/E008/W004: bad scene instance/pin, conflicting/bad-target behavior, or isolated bad runtime behavior input — read the behaviors panel/diagnostics and fix the twin.yaml declaration.",
      "TWN-E009: ghost bookmark ref, internal ref not declared internal, broken bookmarks file/etag, NaN/Infinity/over-cap measure point or bad measure scale — lower roles see only a generic diagnostic with no internal detail; an engineer fixes file/refs and saves again with the fresh etag.",
      "TWN-W005: tag rotate has no history before the first sample (screen opened mid-run) — the angle starts from phase at first observation and the pre-sample span is zero speed; replaying the same angle needs the same sample history, scrubbing within one observed session reproduces it."
    ],
    "limits": [
      "The twin sends no commands and writes no tag/journal/operator-log; all device operation goes through faceplate/HMI with its own confirm/audit — a node click is not a command.",
      "Colour/state follow the current simulation (sim time/simulated tags); the twin does not connect to a real PLC/device — real SCADA is the separate comms path.",
      "The GLB model is served to every role that can view the twin: do not embed secrets in GLB geometry/node names if trainees may view it; internal only hides binding/notes/bookmarks in DTO/API, not geometry boxes in the shared asset.",
      "No transform gizmo/section view on this screen: isolate/hide/bookmark/measure are view state, do not edit twin.yaml (except engineer-saved bookmarks), and are not field-position evidence; measure scale comes from scene.measure, so a wrong scale is a systematic distance error."
    ]
  },
  "twin-workflow": {
    "title": "Twin workflow: core-twin sample, export GLB, write twin.yaml/behaviors/measure, bookmarks, pack it, budgets",
    "purpose": "Reusable twin build process: start from the synthetic core-twin pack or export self-contained GLBs within the scene-total budget, name nodes stably, write twin/twin.yaml single/multi-instance scene + bindings/mapping + all 8 read-only behaviors + scene.measure, validate/save with etag, create per-project camera bookmarks, optionally pack GLB + twin/*.yaml into a data pack so the validator blocks invalid scene/behavior/mapping on install/enable/upgrade/create.",
    "when": "Adding a twin to a new project, receiving a CAD/E3D model, packing a sample twin for reuse, or preparing the real field model X-011.",
    "steps": [
      "Quick trial with core-twin: Libraries → enable core-twin@1.0.0 for the project (before enabling, model refs fail TWN-E006 and trainees do not see the pack), copy the pack twin/twin.yaml as a starting point or point instances at pack:core-twin/twin/models/sample-motor.glb/sample-pump.glb with the pack sha256 pins, then remap SAMPLE_* equipment/tags/alarms to the project catalog and check INTERNAL_DEMO node/behavior role filtering. This is a named-box synthetic fixture, X-011 is not available — never geometry/FAT evidence.",
      "Export binary glTF 2.0 GLB self-contained: embedded BIN buffer/images or small png/jpeg/webp data-URI images; no external http/file/path URIs, no Draco/meshopt/KTX2/sparse/morph in this foundation — the validator rejects them explicitly (TWN-E002/E003) instead of rendering approximately.",
      "Stay within scene-TOTAL hard budgets: sum every instance (same model counted per draw) + clone subtrees + procedural — bytes ≤50 MiB, drawn triangles ≤1,000,000, primitives ≤5000, textures ≤64/≤32M pixels, accessor bytes ≤50 MiB, instances ≤256; decimate/LOD/atlas externally, never multiply instances to dodge the single-GLB cap.",
      "Name GLB nodes stably and uniquely for bound nodes (e.g. M01_Body); a duplicated name makes binding to it fail with TWN-E005.",
      "Write strict twin/twin.yaml: kind twinScene, version 1, honest synthetic flag; legacy scene.model (main instance) OR scene.models[] {id, model, quoted sha256 pin, finite transform position/rotationDeg/scale, internal} — never both. nodes[] globally unique id + modelInstance (required with several instances) + modelNode/equipment/tag/alarmId/unit/stateRule/colors/decorative/internal. behaviors[] up to 500: strict rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot, no same node+property conflict (rotation/position by axis, scaleY, color, visibility, label, hotspot). scene.measure {metersPerUnit (0, 1,000,000], unit} declares the measure scale explicitly, default 1 unit = 1 m. There is no command/write-tag field in the schema.",
      "Day-to-day mapping uses the Mapping editor panel instead of hand edits: suggestions only propose, Validate/preview, explicit confirm, save-etag preserving YAML comments; hand-edited twin.yaml still goes through Validate/Save-etag.",
      "Pin sha256 per instance to lock a model: write sha256: \"abc…\" quoted (an unquoted all-digit pin is parsed by YAML as a number); a pack winner/hash change against the pin lands in Problems TWN-E007 and bytes are not served — updating a pin is a deliberate decision, and the DTO shows current sha/source so winner changes are visible.",
      "Validate on screen (engineer) or save with etag: the server checks schema + GLB (structure, accessor/bufferView overflow, finite vertices, matching min/max, indices within count, texture headers/pixels) + catalog bindings before the atomic write; fix all TWN-E*, review TWN-W002 unbound.",
      "Pack it: place *.glb + twin/*.yaml in the pack with correct provides/assets manifest entries; the pack validator checks every instance GLB + twin yaml scene/behaviors + relative model ref + pin + modelNode in the correct instance + scene-total budget on install/enable/upgrade/create — failure blocks, never edit expectations to go green. Behavior tag/alarm targets are checked when the project opens (packs have no catalog).",
      "Crusher-sequence ships a crusher-line twin (examples/crusher-sequence/twin/, synthetic Blender model with sha256 pin, build source in scripts/blender-crusher/ outside CI): AF01 rollers rotate by AF01_SPEED_FB % × scale 3.6 (the tag holds S7 raw 0..27648 in TagDB/PLC, scaling declares eng 0..100 % and the twin converts raw→eng before computing behaviors/labels like Watch — the AF01 label stays in %, never raw), CR01 rotor 540 / BC 360 / FN01 720 °/s display speeds gated by each machine RUN_FB enableTag, AF01/CT01 labels, LSHH01 hotspot, BIN01 static illustrative 80% level not wired to a tag. Speeds are display speeds, not real shaft speed/FAT evidence; real model X-011 is still open.",
      "Declare new behaviors with exact semantics: translate axis + numeric tag + inputMin<inputMax + min/maxOffsetM (|offset|≤1000 m, fraction clamped 0..1); visibility/hotspot exactly one alarmId/Bool tag, visibility visibleWhen active|inactive; label template exactly one {value}, plain text with deterministic formatting/caps; hotspot string or vi/en text + optional colour. Rotate: Bool enableTag gates constant/tag, scaleDegPerSecPerUnit only with a tag, non-zero, |scale|≤3600, ±3600 cap after scaling; piecewise-constant integral of effective-speed sample history, zero speed before the first sample + TWN-W005, last speed held between/after samples, bad spans zero speed + TWN-W004, accumulated cap 1e12 degrees.",
      "Operational bookmarks: an engineer saves standard camera angles + selection/isolate/hide to twin/bookmarks.yaml via the UI (atomic validate-before-write etag + audit, max 100); a bookmark containing internal refs must declare internal: true or it fails TWN-E009, and lower roles are filtered out server-side. Do not hand-edit bookmarks.yaml while the app writes it; on etag conflict, reload.",
      "Check roles: sign in as trainee/witness and confirm internal nodes/behaviors/bookmarks/notes and unenabled packs are absent; check Watch↔twin selection, isolate/hide/show-all, a 3-4-5 measure at the declared scale, Show list fallback and a no-WebGL machine; state synthetic vs real X-011 model in the note/project Help."
    ],
    "statuses": [
      "Missing twin.yaml is a valid state: simulation/baseline hashes unchanged and the 3D chunk is not loaded; a present-but-broken model yields TWN-* diagnostics + fallback while the sim keeps running.",
      "Same GLB + twin.yaml + tag/alarm gives the same colour/state (pure derivation, 100 ms coalescing, last value wins); FPS/auto-quality only changes resolution/shadows, never state semantics.",
      "Passing the pack twin validator does not prove field correctness; SHA256SUMS/lock is the integrity anchor, no PKI yet — install packs only from trusted sources.",
      "The same speed-sample history + simTime gives the same integrated rotate angle (replay/scrub/history snapshot agree); web-observed history starts when the screen opens, so opening late carries TWN-W005 and full server journal history remains an open limit."
    ],
    "errors": [
      "TWN-E004 over budget: reduce triangles/textures/file in the export pipeline, split the scene, or instance repeated equipment — never raise the cap in code to pass.",
      "TWN-E002 external ref: embed buffer/images in the GLB or ship the asset in pack/project and reference twin/models/ or pack: — the twin loads nothing from the network.",
      "TWN-E006 escaping model ref: paths must be twin/**/*.glb in the project or relative inside the pack; backslash/absolute/../ are rejected.",
      "Unit mismatch binding (TWN-E005): declare unit exactly matching tag scaling, no silent conversion; numeric tags add a stateRule, Bool tags need none.",
      "TWN-E009 bookmark/measure: ghost bookmark ref, undeclared internal, broken file/etag, non-finite/over-cap measure point, metersPerUnit ≤0/over cap — fix refs/scale/points, never loosen the validator.",
      "TWN-W005 rotate missing history: not a declaration error; record that the angle integrates only from the first observed sample and do not compare absolute angles with a session opened earlier unless a shared journal history exists."
    ],
    "limits": [
      "The real field model X-011 (CAD/E3D pipeline, true positions/coordinates, target-machine LOD) is not available; the synthetic fixture only proves binding/render/fallback mechanics.",
      "No Draco/meshopt/KTX2 decoders, no drag-drop transform gizmo/pivot, section view, GLB animation or multi-user sync; behaviors are read-only transform/colour/label from sim time/tags/alarms, and tag rotate integrates observed history while full server-supplied journal history remains open.",
      "FPS/budget measurement on real GPU/tablet/rig is NOT RUN; headless swiftshader/CPU validation numbers state their environment and do not replace target-machine acceptance."
    ]
  },
};
