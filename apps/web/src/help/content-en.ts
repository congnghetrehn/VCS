// Nội dung Help en khai báo có cấu trúc — @vcs/web (P6.7.0).
// Nạp lười qua content.ts; không chôn chuỗi dài trong component.
// Ba lớp: overview/workflow/contextual (bổ sung anh Tiến 16:40 22/12).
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
  },
  "data-sources": {
    "title": "Data sources and import",
    "purpose": "Declare and import IO lists, tag lists and equipment tables from Excel/CSV/TIA export.",
    "when": "On new data or signal list updates.",
    "steps": [
      "1. Pick source type, download template if needed.",
      "2. Upload file, review staging and column mapping.",
      "3. Confirm import; read per-row diagnostics.",
      "4. Run consistency checks."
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
      "1. Run consistency check.",
      "2. Filter by error/warning.",
      "3. Open each mismatch, fix at source.",
      "4. Rerun until errors are gone."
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
      "1. Select equipment on the diagram.",
      "2. Inspect in/out links and interlocks.",
      "3. Filter by area/type."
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
      "1. Open findings by severity.",
      "2. Assign fix, accept with reason, or defer.",
      "3. Rerun review to confirm closure."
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
      "1. Find the object.",
      "2. Review all references.",
      "3. Rename via the rename function for consistent updates."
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
      "1. Open the legacy screen from the data menu.",
      "2. Check the matrix and export if needed.",
      "3. Prefer the new Data sources import."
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
      "1. Pick equipment type from library.",
      "2. Set parameters and bind tags.",
      "3. Check model state while running."
    ],
    "statuses": [
      "Out-of-range parameters warn with values."
    ],
    "errors": [
      "Missing tag binding shows UNBOUND; nothing is guessed."
    ],
    "limits": [
      "Full process models are M6.5; this is basic equipment modelling."
    ]
  },
  "controller-setup": {
    "title": "Controller setup",
    "purpose": "Declare PLC/PLCSIM adapters, import programs, check bridge connection.",
    "when": "Connecting VCS to PLCSIM/TIA or changing instance.",
    "steps": [
      "1. Pick adapter and API version.",
      "2. Import program/TIA export.",
      "3. Check connection and tag list.",
      "4. Trial-run in Run overview."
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
      "1. Pick controller (SoftPlc/PLCSIM).",
      "2. Press Run; watch simulation time.",
      "3. Pause/single-step when debugging.",
      "4. Stop and save recording if evidence is needed."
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
      "1. Add tags to the watch table.",
      "2. Read values and signal quality.",
      "3. Write values; force to hold fixed.",
      "4. Remove forces afterwards."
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
      "1. Pick signals and scales.",
      "2. Set trigger if needed.",
      "3. Run simulation; measure with cursors A/B.",
      "4. Export chart data for reports."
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
      "1. Pick injection point and fault type.",
      "2. Activate during run.",
      "3. Observe alarms/interlocks in Events and Watch.",
      "4. Clear fault and confirm recovery."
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
      "1. Filter by level/type.",
      "2. Open an event for tag context.",
      "3. Export journal for reports."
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
      "1. Enable recording before running.",
      "2. Operate; stop recording.",
      "3. Replay and compare result hash.",
      "4. Build a test from the recording."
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
      "1. Create snapshot at desired state.",
      "2. Name it and note conditions.",
      "3. Restore when needed; confirm losing current state."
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
      "1. Check instance and mode.",
      "2. Send run/stop with sufficient role.",
      "3. Confirm state after command."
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
      "1. Filter samples by model.",
      "2. Read preconditions and expected results.",
      "3. Apply to project and bind real PLC commands.",
      "4. Trial-run to confirm declared PASS/FAIL."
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
      "1. Pick equipment group and commands.",
      "2. Write start/stop steps in order.",
      "3. Declare permissives and NA with reasons.",
      "4. Save and run verification."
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
      "1. Pick generation scope.",
      "2. Preview generated tests.",
      "3. Deselect unneeded items, confirm save.",
      "4. Run the generated set."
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
      "1. Create draft, add steps and expectations.",
      "2. Trial-run the draft.",
      "3. Save officially to tests/manual.",
      "4. Run through gate to become evidence."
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
      "1. Filter by status/model.",
      "2. Run selected or all.",
      "3. Open failing tests for detail and flaky history."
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
      "1. Run the test set to completion.",
      "2. Read gate verdict and failing tests.",
      "3. Request waiver with reason/expiry if accepting risk.",
      "4. Lock baseline when gate passes or waiver is valid."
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
      "1. Pick two objects to compare.",
      "2. Review differences by test/status.",
      "3. Open differing items."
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
      "1. View coverage by module/equipment.",
      "2. Open uncovered items to generate/build tests.",
      "3. Rerun to turn planned into proven."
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
      "1. Read current gate verdict.",
      "2. Check valid waivers and flaky tests.",
      "3. Drill into run detail."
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
      "1. Check gate pass/valid waiver and matching hash.",
      "2. Create baseline; it locks immediately when eligible.",
      "3. Later definition changes show Dirty versus baseline."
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
      "1. Pick two versions and stimulus set.",
      "2. Run equivalence.",
      "3. Inspect first divergence with context."
    ],
    "statuses": [
      "Divergence shows time and signal; pass states compared scope."
    ],
    "errors": [
      "EQ-E001: equivalence cannot run.",
      "EQ-W001: comparison scope incomplete warning."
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
      "1. List mutants by scope.",
      "2. Run sample/full with recorded seed.",
      "3. Classify survivors: equivalent or missing test.",
      "4. Add tests and watch score trend."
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
      "1. Create from template or import Excel.",
      "2. Write items, expectations, required evidence.",
      "3. Review and attach locked baseline.",
      "4. Open FAT session from procedure."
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
      "1. Open session from procedure and locked baseline.",
      "2. Execute items, record results and evidence.",
      "3. Raise punch/deviation for failures.",
      "4. Complete and move to witness/signing."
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
      "1. Create punch with A/B/C level.",
      "2. Track fix and retest.",
      "3. Waiver/deviation needs reason, expiry, approver.",
      "4. Close after fix and retest."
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
      "1. Witness signs in with witness role.",
      "2. Review current results and punch.",
      "3. Confirm; confirmation binds to current results."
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
      "1. Check signing conditions on session screen.",
      "2. Engineer signs, witness signs.",
      "3. Export FAT package with signature record and hash."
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
      "1. Generate checklist; missing schema items are explicit.",
      "2. Enter measurements or import Excel via staging.",
      "3. System verdicts by tolerance.",
      "4. Export HTML/XLSX and verifiable ZIP."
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
      "1. Pick session/run and report format.",
      "2. Preview; incomplete sessions export DRAFT only.",
      "3. Export ZIP package.",
      "4. Verify package independently before handover."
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
      "1. Filter by object/person/time.",
      "2. Open record detail.",
      "3. Cross-check baseline/session."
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
    "purpose": "Feature map up to P6.3.12/G6.3 by module: data, run, verification, FAT/acceptance, reports. Each item links to step-by-step workflow and the real screen.",
    "when": "First time using VCS, or locating a feature.",
    "steps": [
      "1. Data: import IO/tag lists, consistency, topology, design review.",
      "2. Run: SoftPlc/PLCSIM simulation, watch/scope/faults/events, recordings, snapshots.",
      "3. Verification: scenario library, sequences, builder, test runs, gate/baseline, equivalence, mutation.",
      "4. FAT: procedures, sessions, punch, witness, lite signing, loop check/SAT, FAT package.",
      "5. Reports and audit: export reports, verify packages, append-only log."
    ],
    "statuses": [
      "Passed/Failed/Blocked/Dirty/Locked/Waived/Unbound always carry icon plus text.",
      "Strong colour is for abnormal states; HMI-calm stays neutral per ISA-101."
    ],
    "errors": [
      "Cannot find a feature: search Help by keyword or diagnostic code.",
      "Placeholder screens state their planned phase; the feature is not out yet."
    ],
    "limits": [
      "M6.4 HMI, M6.5 advanced model/control and M6.6 3D are not complete; overview covers up to G6.3.",
      "Not yet proven on company PLC/SCADA; samples are synthetic fixtures."
    ]
  },
  "overview-data": {
    "title": "Data module overview",
    "purpose": "Where project data enters VCS and is cross-checked: sources/import, consistency, topology, design review, references.",
    "when": "At project start, on new IO/tag lists, before verification.",
    "steps": [
      "1. Import data sources (Excel/CSV/tag list).",
      "2. Run consistency checks.",
      "3. Review equipment topology.",
      "4. Work design-review findings.",
      "5. Trace references before rename/delete."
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
      "1. Open Run overview, pick controller, start.",
      "2. Watch tags, force values when needed.",
      "3. Scope charts with triggers.",
      "4. Inject faults, read Events.",
      "5. Record sessions for replay or test building."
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
      "1. Pick/write scenarios or sequences.",
      "2. Generate tests or build manually.",
      "3. Run tests, read gate verdict.",
      "4. Lock baseline when gate passes.",
      "5. Equivalence compares behaviour; mutation measures test quality."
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
      "1. Write FAT procedure from template or Excel.",
      "2. Open session on locked baseline, execute items.",
      "3. Record punch/deviation.",
      "4. Witness confirms, lite-sign when eligible.",
      "5. Export and independently verify the FAT package."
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
    "title": "HMI screens",
    "purpose": "Existing HMI screen list; new designer/runtime is M6.4.",
    "when": "Viewing legacy operation screens or preparing M6.4.",
    "steps": [
      "1. Open HMI screen list.",
      "2. Pick a screen to view.",
      "3. Record designer needs for M6.4."
    ],
    "statuses": [
      "Legacy screens carry a transition banner."
    ],
    "errors": [
      "Screen does not load: check open project and HMI data."
    ],
    "limits": [
      "New HMI designer/runtime not out yet (P6.4.1)."
    ]
  }
};
