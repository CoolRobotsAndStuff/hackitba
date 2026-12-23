# HALeph

Local desktop orchestrator for your projects. You declare what changed —
*"la entrega de física se atrasó dos días"* — and HALeph reads your Notion
task board and Rize productivity data, reasons over dependencies with a
local LLM, proposes a plan, and executes it in Notion after your
confirmation. Everything runs on your machine; there is no server.

Beyond default rescheduling, HALeph is programmable: **capability files**
(your own, or AI-generated from a description) teach it workflows like
"when Rize shows low focus, push Notion tasks that have slack" — the file
names the tools, the AI decides each concrete change. A built-in
**productivity coach** adds what Rize deliberately leaves out: negative
reinforcement when you run under your daily focus target, and
progressive-overload proposals (Atomic Habits) you accept or reject like
any plan.

## Requirements

- **Node.js 18+** and npm (development only — packaged builds bundle everything).
- **[Ollama](https://ollama.com)** with a tool-calling model:
  ```bash
  ollama pull qwen2.5:7b
  ollama serve        # usually starts automatically after install
  ```
- Optional integrations (the app works without them, with empty context):
  - **Notion**: create an *internal integration* at
    [notion.so/my-integrations](https://www.notion.so/my-integrations) → copy the
    token (`ntn_…`/`secret_…`). Then open your tasks database in Notion →
    `…` menu → *Connections* → add your integration. The **database ID** is the
    32-character hex segment in the database URL
    (`notion.so/yourname/<DB_ID>?v=…`). A **date property** on the database is
    what makes tasks appear in Notion Calendar; a relation property named like
    "depends"/"blocked by" enables dependency scheduling.
  - **Rize**: Rize desktop app → *Settings* → *API* → generate a key
    (paid Rize plans include API access).

## Run (development, this machine)

```bash
cd app
npm install
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox   # Linux, after every npm install
unset ELECTRON_RUN_AS_NODE                                  # needed in VSCode terminals
npm start
```

- Toggle the overlay with **Ctrl+Alt+Space** (also in the system tray).
- First run: ⚙ Configuración → paste tokens → Guardar. The startup card in
  the feed shows what is connected.

For the full step-by-step guide — where every API key comes from, the
Windows clean-machine procedure, expected results per test — see
**[TESTING.md](TESTING.md)**.

## Test checklist

1. **No credentials**: report anything → the plan should come back with empty
   actions and a warning naming what is unconfigured.
2. **Ollama only**: stop `ollama serve` → the status card must show
   "Ollama no responde"; start it and reopen the overlay.
3. **Notion round-trip**: with token + DB id saved, report
   *"creá una tarea 'prueba haleph' para mañana"* → confirm → the page appears
   in the database and (having a date) in Notion Calendar.
4. **Capabilities**: Configuración → Capacidades → enable the bundled example,
   or describe one and *Generar con IA* (generated files start disabled — review,
   then enable). *Abrir carpeta* opens the folder where your own `.js` files go.
5. **Auto-discovery**: add any API with a public JSON OpenAPI spec
   (name + base URL) and watch its operations join the plannable tools.

## Build distributables

```bash
cd app
npm run build       # Linux AppImage → app/dist/HALeph-<version>.AppImage
npm run build-win   # Windows portable .exe + installer (see note)
```

**Windows-on-Linux note:** cross-building needs 32-bit Wine for the exe
resource stamping: `sudo dpkg --add-architecture i386 && sudo apt-get update
&& sudo apt-get install wine32:i386`. Without it the build stops after
producing an unstamped `dist/win-unpacked/HALeph.exe`. Building on an actual
Windows machine (or CI) needs no Wine at all.

## Connecting more APIs / extending

- Any API with a JSON OpenAPI spec: ⚙ → *APIs personalizadas* (no code).
- New integration with custom logic: one file in `app/src/connectors/`
  implementing the contract in `registry.js` — it is auto-discovered at startup
  and its credential fields appear in Configuración automatically.
- Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing code. The
  per-function reference generates from the JSDoc comments:
  `cd app && npm run docs` → [docs/API.md](docs/API.md).
