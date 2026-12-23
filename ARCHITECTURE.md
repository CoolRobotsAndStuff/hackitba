# HALeph — Architecture

The map of how this codebase is built and why. Read it before changing code: find the module that owns a responsibility, follow its conventions, and respect the invariants below. For what HALeph *is* and how to run it, see the README; for the practical test checklist, TESTING.md; for the generated per-function reference, docs/API.md (`npm run docs`).

> History: v1 (HackITBA) was an Electron overlay + Python/Flask backend orchestrating Jira, Google Calendar and Slack through n8n. That stack was removed in v2.0; it survives only in git history. The `version-control/` docs record that era and the design thinking; where they conflict with this file, this file wins.

## Overview

HALeph is a **fully local desktop app**: one Electron process plus a local Ollama the user runs themselves — no server anywhere. It does two jobs:

1. **Orchestrator** — the user declares a fact in the report bar ("T-14 se atrasó dos días"); HALeph gathers context from its connectors (Notion tasks, Rize productivity), computes the hard math (dependency order, critical path, deadline probability, schedule performance), activates any matching *capabilities* (user-programmed workflows), asks the LLM for a plan of connector actions, and executes them after explicit confirmation.
2. **Productivity coach** — deterministic, student-centered logic over Rize data and HALeph's own local log: negative reinforcement when today's focus runs under target, and progressive-overload proposals (Atomic Habits) that the user accepts or rejects like any other plan.

The UI is three pages — Actividad (feed of cards + report bar), Historial (executed plans + productivity log), Configuración — deliberately not a chat: the AI asks permission through cards and reports back, it never converses.

```
report ─▶ planner ─▶ context = Σ connector.gatherContext()
             │              + scheduler (dependency timeline)
             │              + metrics (CPM · PERT · student-EVM)
             ├─ capabilities.activeFor(report, context) ──┐ injected into
             ▼                                            │ system prompt
        ai.generatePlan (Ollama default / Claude opt.) ◀──┘
             ▼
   plan card ── user confirms ──▶ connectors.executeAction() per action

hourly ─▶ coach.check ─▶ threshold → OS notification
                         proposals → feed cards (Aceptar / Rechazar)
```

## Modules (`app/`)

### Main process (`src/`)

- **`main.js`** — entry point: wires shell + IPC, runs the hourly coach check whose threshold alerts become OS notifications. Nothing else.
- **`window.js`** — OS shell: overlay window, tray, `Ctrl+Alt+Space`, Linux `.desktop` install. Tray-first: only the very first launch opens the window unprompted.
- **`preload.js`** — the context bridge; the UI's whole capability surface is `window.haleph`. In 1:1 lockstep with `ipc.js`.
- **`ipc.js`** — every IPC channel in one file. Handlers never throw across the boundary.
- **`store.js`** — the only module touching `electron-store`: settings (per-connector credentials shaped by `authFields`), plan history, HALeph's **local productivity log** (one record per day: focus minutes vs. target), and coach state (current target, dismissals). Reads are normalized against defaults so schema evolution never crashes old stores.

### Intelligence (`src/core/`)

- **`planner.js`** — the report→plan cycle. Connector-agnostic: context is whatever configured connectors' `gatherContext()` returns; a connector providing `tareas` additionally feeds the scheduler and metrics. Drops any LLM action naming a nonexistent tool.
- **`scheduler.js`** — dependency timeline (topological layering of day-expanded tasks). Cycle-safe.
- **`metrics.js`** — the hard-coded planning math, all deterministic and computed *for* the LLM, never *by* it. CPM forward/backward pass (early/late start-finish, slack, critical path); PERT three-point estimates derived from single durations (O=0.75·M, P=1.5·M — documented heuristic) with normal-CDF deadline probability; student-EVM (schedule side only, effort in days: SPI = EV/PV).
- **`coach.js`** — the productivity coach. Recency-weighted capacity (0.9^age decay: all history counts, recent days dominate), threshold check (negative reinforcement), progressive-overload target proposals (raise after 5/7 hits, lower after 3/5 misses or when a new habit's target outruns capacity), workload pile-up (≥4 tasks due in 3 days → propose intensive days), and biggest-time-loss capability proposals. Every target change is a proposal — the coach never moves the target itself.
- **`openapi.js`** — auto-discovery infrastructure: JSON OpenAPI spec → runtime tools (≤40/API), cached in `userData/openapi_cache/`.

### Integrations (`src/connectors/`)

- **`registry.js`** — **scans this directory at startup** and registers every module satisfying the connector contract (typedef in the file: `name`, `displayName`, `authFields`, `tools`, `execute`, `isConfigured`, optional `gatherContext`). Adding an integration = one file; its credential fields appear in Configuración automatically. Sole dispatcher for action execution; merges auto-discovered APIs.
- **`notion.js`** — tasks *and* calendar (dated pages surface in Notion Calendar). Introspects the database schema once; a relation property named like "depends"/"blocked" becomes the dependency edge.
- **`rize.js`** — productivity context via Rize GraphQL (`Bearer` key). Read-only; `SUMMARY_QUERY` is the one constant to adjust if Rize's schema drifts.

### Capabilities (`src/capabilities/`)

- **`registry.js`** — loads user capability files from `<userData>/capabilities/` (cache-busted per report; broken files surface as errors in Configuración). **HALeph ships with zero capabilities** — only connectors and the generators exist out of the box; every capability is user-added or user-approved generated code.
- **`generator.js`** — `generate()` (description → LLM-written file → load-validated → saved **force-disabled** for review) and `suggestFromHistory()` (≥3 plans reusing a tool → feed suggestion).

### AI (`src/ai/`)

- **`index.js`** — owns the `propose_plan` schema, the system prompt, capability-instruction injection. **`ollama.js`** (default) and **`claude.js`** transport messages at `temperature: 0` with the tool call forced; both expose `generateText` for the capability generator.

### UI (`ui/`)

ES modules under `js/` — `main` (pages + flows), `cards` (feed primitives), `logo`, `settings` — plus `index.html`, `styles.css`. Strict CSP; zero network I/O in the UI. Coach and suggestion proposals render as cards with Aceptar/Rechazar, the same permission pattern as plans.

## Cross-cutting invariants

- **The UI is unprivileged** — it reaches the world only through `window.haleph`.
- **The plan contract is the spine:** `{summary, actions: [{connector, tool, params, label}], warnings}`; labels are model-written Spanish rendered verbatim (no label maps anywhere).
- **The model cannot invent tools** — unknown pairs are dropped with a warning before display.
- **Nothing changes state without explicit consent:** plans execute from their card's button; coach targets move only via accepted proposals; generated capabilities are saved disabled until enabled in Configuración.
- **Deterministic math stays deterministic** — CPM/PERT/EVM and every coach decision are code, not model output.
- **Context fails soft; actions fail loud but contained.**
- **Everything is local; tokens are plaintext** in the user-data dir. Capability files are `require()`d with full Node access — same trust as any code the user installs; that is why generated ones start disabled.

## Extension points

- **New connector:** one file in `src/connectors/` per the contract typedef. Registry, settings UI, planner and prompt pick it up with zero other edits.
- **New capability:** a `.js` in the user folder (Configuración → Abrir carpeta) or generate one from a description. Contract typedef in `capabilities/registry.js`.
- **New API without code:** Configuración → APIs personalizadas (JSON OpenAPI specs).
- **New LLM provider:** one file in `src/ai/` (`generatePlan` + `generateText`), a case in `index.js`, an option in the settings select.
- **New coach rule:** a block in `coach.check()` producing an alert/proposal; tuning constants live at the top of the file.

## Conventions

- Code, identifiers and comments in English; user-facing strings, prompts and labels in Spanish.
- Comments: why-not-what; `@file` headers; JSDoc contracts on public functions (Closure-compatible type syntax — `npm run docs` must stay error-free); nothing on trivial helpers.
- Colors only via `:root` variables in `styles.css`.
- Integration failures return `{success, message}`; only programmer errors throw.
- One runtime dependency (`electron-store` pinned v7); HTTP is built-in `fetch`. Dev deps: electron, electron-builder, jsdoc-to-markdown.
- Folder names chosen for Material Icon Theme where standard (`src`, `core`, `ai`, `ui`, `assets`, `docs`); non-standard ones get icons via `.vscode/settings.json` associations.
- Dev quirk: unset `ELECTRON_RUN_AS_NODE` in VSCode terminals.

## Where things live

| Path | Purpose |
|---|---|
| `app/src/main.js` · `window.js` · `ipc.js` · `preload.js` | Entry · OS shell · IPC · bridge |
| `app/src/store.js` | Settings, history, productivity log, coach state |
| `app/src/core/` | planner · scheduler · metrics (CPM/PERT/EVM) · coach · openapi |
| `app/src/connectors/` | registry (dynamic) · notion · rize |
| `app/src/capabilities/` | registry · generator (no capabilities ship) |
| `app/src/ai/` | plan schema + ollama/claude providers |
| `app/ui/` | Three pages (ES modules) |
| `docs/API.md` | Generated reference — `npm run docs`, do not edit by hand |
| `<userData>/capabilities/` · `openapi_cache/` | User capability files · cached specs (runtime) |
| `.legacy-secrets/` | Hackathon-era credentials (git-ignored; app never reads them — delete when sure) |
| `.vscode/settings.json` | Material Icon Theme folder associations |
| `version-control/` | Historical planning docs — background, not authority |

## Deliberate scope decisions (v3-ideas triage)

- **Pomodoro module and ActivityWatch:** replaced by Rize as the single time-data source (user decision).
- **EVM with money:** student adaptation only (effort in days, SPI only).
- **OAuth deep-link sign-in:** tokens-only (user decision); revisit if HALeph is ever distributed.
- **SQLite for productivity data:** `electron-store` JSON instead — same local-only guarantee, zero native-module build cost for the portable exe. Swap for better-sqlite3 only if the log outgrows JSON.
- **Overlay vs. tray:** both — tray-first startup with the overlay window as the on-demand UI.
