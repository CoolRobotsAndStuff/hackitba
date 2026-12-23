## Constants

<dl>
<dt><a href="#PLAN_SCHEMA">PLAN_SCHEMA</a></dt>
<dd><p>The single tool every provider forces the model to call.
<code>label</code> is written by the model in Spanish — the UI renders it verbatim,
so no per-action label map exists anywhere in the frontend.</p>
</dd>
<dt><a href="#SUGGESTION_THRESHOLD">SUGGESTION_THRESHOLD</a></dt>
<dd><p>How many executed plans must reuse a tool before we suggest automating it.</p>
</dd>
<dt><a href="#builtin">builtin</a></dt>
<dd><p>Loaded once at require time; connectors are code, they don&#39;t change at runtime.</p>
</dd>
<dt><a href="#SUMMARY_QUERY">SUMMARY_QUERY</a></dt>
<dd><p>Rize&#39;s public docs only show project queries verbatim; the full schema
lives in their playground (<a href="https://api.rize.io/api/v1/graphiql">https://api.rize.io/api/v1/graphiql</a>). If this
query drifts from the real schema, fix it there and paste it back here —
gql() surfaces the server&#39;s own error message when a field is wrong.</p>
</dd>
<dt><a href="#RECENCY_DECAY">RECENCY_DECAY</a></dt>
<dd><p>Tuning constants — one place, all documented by their names.</p>
</dd>
<dt><a href="#path">path</a></dt>
<dd><p>OpenAPI auto-discovery — turns any API with a JSON OpenAPI/Swagger spec
into planner tools without writing a connector by hand.</p>
<p>Flow: the user adds a base URL in Settings → discover() finds and caches
the spec → specToTools() exposes each operation as a tool the LLM can put
in a plan → execute() performs the real HTTP call.</p>
<p>YAML specs are not supported (keeps the app dependency-free); the standard
JSON endpoints cover the overwhelming majority of published specs.</p>
</dd>
</dl>

## Functions

<dl>
<dt><a href="#split">split()</a></dt>
<dd><p>Anthropic separates system from messages; split before sending.</p>
</dd>
<dt><a href="#generateText">generateText()</a></dt>
<dd><p>Plain text completion (capability generation).</p>
</dd>
<dt><a href="#generatePlan">generatePlan(userInput, context, toolDocs, capabilityInstructions, settings)</a> ⇒ <code>Promise.&lt;{summary: string, actions: Array, warnings: Array}&gt;</code></dt>
<dd><p>Report → validated-shape plan.</p>
</dd>
<dt><a href="#generateCode">generateCode()</a> ⇒ <code>Promise.&lt;string&gt;</code></dt>
<dd><p>Free-text generation for the capability generator (no tool forcing).</p>
</dd>
<dt><a href="#generatePlan">generatePlan()</a> ⇒</dt>
<dd></dd>
<dt><a href="#generateText">generateText()</a></dt>
<dd><p>Plain text completion (capability generation).</p>
</dd>
<dt><a href="#generate">generate(description, settings)</a> ⇒ <code>Promise.&lt;{name: string, file: string}&gt;</code></dt>
<dd><p>Ask the configured LLM to write a capability file from a plain-language
description, validate it actually loads and satisfies the contract, and
save it into the user capabilities folder.</p>
</dd>
<dt><a href="#suggestFromHistory">suggestFromHistory()</a> ⇒ <code>Object</code></dt>
<dd><p>Pattern detection over execution history: a tool used in &gt;= threshold
distinct executed plans, not yet covered by any capability and not
previously dismissed, becomes a suggestion.</p>
<p>Deliberately simple — frequency, not semantics. The LLM adds the semantics
when the user accepts and generate() runs with this description.</p>
</dd>
<dt><a href="#userDir">userDir()</a></dt>
<dd><p>The user&#39;s capability folder, created on first access.</p>
</dd>
<dt><a href="#loadAll">loadAll()</a> ⇒ <code>Array.&lt;Object&gt;</code></dt>
<dd><p>Load every capability file fresh (cache-busted so user edits apply on the
next report, without restarting the app). Broken files are returned with an
<code>error</code> so the settings UI can show what failed instead of hiding it.</p>
</dd>
<dt><a href="#activeFor">activeFor()</a></dt>
<dd><p>Capabilities that apply to this report: enabled, connectors configured,
and shouldActivate (if present) returns true. A throwing shouldActivate
deactivates only its own capability.</p>
</dd>
<dt><a href="#instructionBlock">instructionBlock()</a></dt>
<dd><p>Prompt block appended to the system prompt for each active capability.</p>
</dd>
<dt><a href="#describeAll">describeAll()</a></dt>
<dd><p>Settings-UI listing: everything found, with enabled state and load errors.</p>
</dd>
<dt><a href="#getSchema">getSchema()</a> ⇒ <code>Object</code></dt>
<dd><p>Map the database&#39;s real property names to the roles HALeph needs.</p>
</dd>
<dt><a href="#buildProperties">buildProperties()</a></dt>
<dd><p>Notion properties payload from HALeph&#39;s flat params; unknown roles are skipped.</p>
</dd>
<dt><a href="#gatherContext">gatherContext()</a></dt>
<dd><p>Context fragment: <code>tareas</code> is the conventional key the planner&#39;s scheduler reads.</p>
</dd>
<dt><a href="#describeAll">describeAll()</a></dt>
<dd><p>Contract metadata the settings UI needs to render credential fields.</p>
</dd>
<dt><a href="#availableTools">availableTools()</a></dt>
<dd><p>Tools of every configured connector, builtin and auto-discovered: [{connector, tool}].</p>
</dd>
<dt><a href="#toolDocs">toolDocs()</a></dt>
<dd><p>Plain-text tool documentation injected into the LLM system prompt.</p>
</dd>
<dt><a href="#executeAction">executeAction()</a></dt>
<dd><p>Execute one plan action. Never throws: integration failures come back as
{success: false, message} so one bad action cannot abort a plan.</p>
</dd>
<dt><a href="#status">status()</a></dt>
<dd><p>Configuration snapshot for the status card and settings UI.</p>
</dd>
<dt><a href="#validateKey">validateKey()</a></dt>
<dd><p>Verified query from Rize&#39;s docs — used to validate the API key.</p>
</dd>
<dt><a href="#productivitySummary">productivitySummary()</a></dt>
<dd><p>Work-session minutes for the last <code>days</code> days, grouped by session type.</p>
</dd>
<dt><a href="#weightedCapacity">weightedCapacity()</a></dt>
<dd><p>Exponentially-weighted average of logged focus minutes (recent counts more).</p>
</dd>
<dt><a href="#todayFocusMinutes">todayFocusMinutes()</a></dt>
<dd><p>Today&#39;s focus minutes according to Rize (summary covers the last day).</p>
</dd>
<dt><a href="#biggestTimeLosses">biggestTimeLosses()</a></dt>
<dd><p>Rize&#39;s biggest non-focus time sinks over the last week, largest first.</p>
</dd>
<dt><a href="#upcomingTaskCount">upcomingTaskCount()</a></dt>
<dd><p>Notion tasks due within the pile-up window (workload pressure signal).</p>
</dd>
<dt><a href="#check">check()</a> ⇒ <code>Promise.&lt;Array.&lt;Object&gt;&gt;</code></dt>
<dd><p>Run every check and return alerts for the UI. Never throws: with Rize
unreachable it returns whatever could be computed (possibly []).</p>
</dd>
<dt><a href="#accept">accept()</a></dt>
<dd><p>Apply an accepted proposal. Returns a user-facing confirmation string.</p>
</dd>
<dt><a href="#pertEstimate">pertEstimate()</a></dt>
<dd><p>PERT three-point estimates derived from a single duration. Students won&#39;t
enter optimistic/pessimistic values by hand, so we derive them with a
documented heuristic: O = 0.75·M, P = 1.5·M (delays are likelier and
larger than windfalls — the asymmetry is deliberate).</p>
</dd>
<dt><a href="#normalCdf">normalCdf()</a></dt>
<dd><p>Standard normal CDF via the Abramowitz–Stegun erf approximation (|ε| &lt; 1.5e-7).</p>
</dd>
<dt><a href="#cpm">cpm(tasks)</a> ⇒ <code>Object</code></dt>
<dd><p>CPM forward/backward pass over a task graph.</p>
</dd>
<dt><a href="#deadlineProbability">deadlineProbability()</a> ⇒</dt>
<dd><p>Probability of finishing the critical path within <code>availableDays</code>,
treating the path duration as normal with PERT mean/variance per task
(central limit over the chain — the classical PERT assumption).</p>
</dd>
<dt><a href="#spi">spi()</a></dt>
<dd><p>Student EVM — schedule side only, effort in days.
PV: effort that should be complete by today (tasks whose end date passed).
EV: effort of tasks actually marked done.
SPI = EV / PV; &lt; 1 means behind plan. Null when nothing was planned yet.</p>
</dd>
<dt><a href="#discover">discover()</a></dt>
<dd><p>Find, download, and cache a spec. Returns { spec, specUrl }.</p>
</dd>
<dt><a href="#specToTools">specToTools()</a></dt>
<dd><p>Convert spec operations into the shared tool format.</p>
</dd>
<dt><a href="#execute">execute()</a></dt>
<dd><p>Execute one discovered operation against the live API.</p>
</dd>
<dt><a href="#taskDays">taskDays()</a></dt>
<dd><p>Days a task spans, from its dates (Notion has no estimate field).</p>
</dd>
<dt><a href="#computeTimeline">computeTimeline()</a></dt>
<dd><p>Dependency-ordered timeline; null when no task declares dependencies.</p>
</dd>
<dt><a href="#gatherContext">gatherContext()</a></dt>
<dd><p>Build the LLM context from every configured connector. Context failures
degrade to warnings — a dead integration never blocks planning.</p>
</dd>
<dt><a href="#computeMetrics">computeMetrics()</a></dt>
<dd><p>Deterministic CPM/PERT/EVM summary for the LLM: which tasks are critical
vs. slack-bearing, the deadline probability, and schedule performance.
Only computed when the dependency graph is acyclic (computeTimeline passed).</p>
</dd>
<dt><a href="#generatePlan">generatePlan()</a></dt>
<dd><p>Report → plan: gather context, activate matching capabilities, call the
LLM, and drop any action naming a tool that does not exist (the model must
not invent tools — dropped ones surface as a warning).</p>
</dd>
<dt><a href="#executePlan">executePlan()</a></dt>
<dd><p>Run every confirmed action sequentially; each result is {success, message, label}.</p>
</dd>
<dt><a href="#getTaskTimeline">getTaskTimeline(tasks)</a> ⇒ <code>Object</code></dt>
<dd></dd>
<dt><a href="#timelineToNames">timelineToNames()</a></dt>
<dd><p>Human-readable timeline for LLM context: original task names per day,
deduplicated (a 3-day task appears on each of its 3 days, once per day).</p>
</dd>
<dt><a href="#notifyCoachAlerts">notifyCoachAlerts()</a></dt>
<dd><p>Hourly negative-reinforcement pass: threshold alerts become OS notifications.</p>
</dd>
<dt><a href="#getSettings">getSettings()</a></dt>
<dd><p>Settings, normalized: electron-store persists across schema changes, so a
store written by an older version may lack sections. Missing sections fall
back to defaults instead of crashing readers.</p>
</dd>
<dt><a href="#saveSettings">saveSettings()</a></dt>
<dd><p>Merge a partial settings object into the stored one, one section deep.
A save of <code>{connectors: {...}}</code> never wipes <code>llm</code> — but note each section
is replaced wholesale, so callers must send complete sections.</p>
</dd>
<dt><a href="#getProductivity">getProductivity()</a></dt>
<dd><p>Daily records, most recent first; each holds date, focusMinutes, target, met.</p>
</dd>
<dt><a href="#recordToday">recordToday()</a></dt>
<dd><p>Upsert today&#39;s record (one per date — repeated coach checks refresh it,
they never duplicate it).</p>
</dd>
<dt><a href="#isFirstLaunch">isFirstLaunch()</a></dt>
<dd><p>True exactly once: the very first run shows the window; later runs start in the tray.</p>
</dd>
<dt><a href="#installDesktopFile">installDesktopFile()</a></dt>
<dd><p>On Linux (Wayland) the dock icon only resolves through a .desktop file,
so we install one pointing at the current executable on every launch.</p>
</dd>
<dt><a href="#create">create()</a></dt>
<dd><p>Build the whole shell: overlay window (right edge, 55% height), tray,
shortcut. Call once from app.whenReady().</p>
</dd>
</dl>

## Typedefs

<dl>
<dt><a href="#Capability">Capability</a> : <code>object</code></dt>
<dd><p>Capability registry — user-programmable behavior.</p>
<p>A capability is a small JS file that teaches HALeph a workflow: WHEN a
situation applies (<code>shouldActivate</code>) and WHAT to do about it
(<code>instructions</code>, injected into the LLM&#39;s system prompt). The file names the
connectors and tools to use; the AI decides the concrete changes per case.
This is the n8n-like layer, except the branching logic is the model.</p>
<p>Files load from <code>&lt;userData&gt;/capabilities/</code> — the user&#39;s own, editable at
any time. HALeph ships with NO capabilities: only the connectors and the
generator exist out of the box; every capability is user-added or
user-approved generated code.</p>
<p>THE CAPABILITY CONTRACT — a file must <code>module.exports</code> at least:</p>
</dd>
<dt><a href="#Connector">Connector</a> : <code>object</code></dt>
<dd><p>Connector registry — the single seam between the planner/executor
and every integration.</p>
<p>DYNAMIC LOADING: at startup this file scans its own directory and registers
every module that satisfies the connector contract below. Adding an
integration is therefore one file — no list to edit, no other code touched.
Auto-discovered OpenAPI connectors join at runtime from settings.customApis.</p>
<p>THE CONNECTOR CONTRACT — a module in this directory is a connector iff it
exports at least:</p>
</dd>
</dl>

<a name="PLAN_SCHEMA"></a>

## PLAN\_SCHEMA
The single tool every provider forces the model to call.
`label` is written by the model in Spanish — the UI renders it verbatim,
so no per-action label map exists anywhere in the frontend.

**Kind**: global constant  
<a name="SUGGESTION_THRESHOLD"></a>

## SUGGESTION\_THRESHOLD
How many executed plans must reuse a tool before we suggest automating it.

**Kind**: global constant  
<a name="builtin"></a>

## builtin
Loaded once at require time; connectors are code, they don't change at runtime.

**Kind**: global constant  
<a name="SUMMARY_QUERY"></a>

## SUMMARY\_QUERY
Rize's public docs only show project queries verbatim; the full schema
lives in their playground (https://api.rize.io/api/v1/graphiql). If this
query drifts from the real schema, fix it there and paste it back here —
gql() surfaces the server's own error message when a field is wrong.

**Kind**: global constant  
<a name="RECENCY_DECAY"></a>

## RECENCY\_DECAY
Tuning constants — one place, all documented by their names.

**Kind**: global constant  
<a name="path"></a>

## path
OpenAPI auto-discovery — turns any API with a JSON OpenAPI/Swagger spec
into planner tools without writing a connector by hand.

Flow: the user adds a base URL in Settings → discover() finds and caches
the spec → specToTools() exposes each operation as a tool the LLM can put
in a plan → execute() performs the real HTTP call.

YAML specs are not supported (keeps the app dependency-free); the standard
JSON endpoints cover the overwhelming majority of published specs.

**Kind**: global constant  
<a name="split"></a>

## split()
Anthropic separates system from messages; split before sending.

**Kind**: global function  
<a name="generateText"></a>

## generateText()
Plain text completion (capability generation).

**Kind**: global function  
<a name="generatePlan"></a>

## generatePlan(userInput, context, toolDocs, capabilityInstructions, settings) ⇒ <code>Promise.&lt;{summary: string, actions: Array, warnings: Array}&gt;</code>
Report → validated-shape plan.

**Kind**: global function  

| Param | Type | Description |
| --- | --- | --- |
| userInput | <code>string</code> | The user's declarative report. |
| context | <code>object</code> | Whatever the planner gathered (tasks, timeline, productivity). |
| toolDocs | <code>string</code> | Plain-text docs of every available connector tool. |
| capabilityInstructions | <code>string</code> | Prompt block of active capabilities ('' when none). |
| settings | <code>object</code> | The llm section of app settings. |

<a name="generateCode"></a>

## generateCode() ⇒ <code>Promise.&lt;string&gt;</code>
Free-text generation for the capability generator (no tool forcing).

**Kind**: global function  
**Returns**: <code>Promise.&lt;string&gt;</code> - The model's raw text response.  
<a name="generatePlan"></a>

## generatePlan() ⇒
**Kind**: global function  
**Returns**: the propose_plan arguments. Falls back to parsing JSON out of the
content because some local models answer inline instead of tool-calling.  
<a name="generateText"></a>

## generateText()
Plain text completion (capability generation).

**Kind**: global function  
<a name="generate"></a>

## generate(description, settings) ⇒ <code>Promise.&lt;{name: string, file: string}&gt;</code>
Ask the configured LLM to write a capability file from a plain-language
description, validate it actually loads and satisfies the contract, and
save it into the user capabilities folder.

**Kind**: global function  
**Throws**:

- when the model's output is not loadable — nothing is saved.


| Param | Type | Description |
| --- | --- | --- |
| description | <code>string</code> | What the user wants automated, in their words. |
| settings | <code>object</code> | Full app settings (LLM section + connectors). |

<a name="suggestFromHistory"></a>

## suggestFromHistory() ⇒ <code>Object</code>
Pattern detection over execution history: a tool used in >= threshold
distinct executed plans, not yet covered by any capability and not
previously dismissed, becomes a suggestion.

Deliberately simple — frequency, not semantics. The LLM adds the semantics
when the user accepts and generate() runs with this description.

**Kind**: global function  
<a name="userDir"></a>

## userDir()
The user's capability folder, created on first access.

**Kind**: global function  
<a name="loadAll"></a>

## loadAll() ⇒ <code>Array.&lt;Object&gt;</code>
Load every capability file fresh (cache-busted so user edits apply on the
next report, without restarting the app). Broken files are returned with an
`error` so the settings UI can show what failed instead of hiding it.

**Kind**: global function  
**Returns**: <code>Array.&lt;Object&gt;</code> - Each loaded capability plus its file path; a file
  that failed to load carries an error message instead of instructions.  
<a name="activeFor"></a>

## activeFor()
Capabilities that apply to this report: enabled, connectors configured,
and shouldActivate (if present) returns true. A throwing shouldActivate
deactivates only its own capability.

**Kind**: global function  
<a name="instructionBlock"></a>

## instructionBlock()
Prompt block appended to the system prompt for each active capability.

**Kind**: global function  
<a name="describeAll"></a>

## describeAll()
Settings-UI listing: everything found, with enabled state and load errors.

**Kind**: global function  
<a name="getSchema"></a>

## getSchema() ⇒ <code>Object</code>
Map the database's real property names to the roles HALeph needs.

**Kind**: global function  
**Throws**:

- when the database has no title property (not a usable database).

<a name="buildProperties"></a>

## buildProperties()
Notion properties payload from HALeph's flat params; unknown roles are skipped.

**Kind**: global function  
<a name="gatherContext"></a>

## gatherContext()
Context fragment: `tareas` is the conventional key the planner's scheduler reads.

**Kind**: global function  
<a name="describeAll"></a>

## describeAll()
Contract metadata the settings UI needs to render credential fields.

**Kind**: global function  
<a name="availableTools"></a>

## availableTools()
Tools of every configured connector, builtin and auto-discovered: [{connector, tool}].

**Kind**: global function  
<a name="toolDocs"></a>

## toolDocs()
Plain-text tool documentation injected into the LLM system prompt.

**Kind**: global function  
<a name="executeAction"></a>

## executeAction()
Execute one plan action. Never throws: integration failures come back as
{success: false, message} so one bad action cannot abort a plan.

**Kind**: global function  
<a name="status"></a>

## status()
Configuration snapshot for the status card and settings UI.

**Kind**: global function  
<a name="validateKey"></a>

## validateKey()
Verified query from Rize's docs — used to validate the API key.

**Kind**: global function  
<a name="productivitySummary"></a>

## productivitySummary()
Work-session minutes for the last `days` days, grouped by session type.

**Kind**: global function  
**Throws**:

- on network/schema errors — the planner converts that into a warning.

<a name="weightedCapacity"></a>

## weightedCapacity()
Exponentially-weighted average of logged focus minutes (recent counts more).

**Kind**: global function  
<a name="todayFocusMinutes"></a>

## todayFocusMinutes()
Today's focus minutes according to Rize (summary covers the last day).

**Kind**: global function  
<a name="biggestTimeLosses"></a>

## biggestTimeLosses()
Rize's biggest non-focus time sinks over the last week, largest first.

**Kind**: global function  
<a name="upcomingTaskCount"></a>

## upcomingTaskCount()
Notion tasks due within the pile-up window (workload pressure signal).

**Kind**: global function  
<a name="check"></a>

## check() ⇒ <code>Promise.&lt;Array.&lt;Object&gt;&gt;</code>
Run every check and return alerts for the UI. Never throws: with Rize
unreachable it returns whatever could be computed (possibly []).

**Kind**: global function  
**Returns**: <code>Promise.&lt;Array.&lt;Object&gt;&gt;</code> - Alerts with id, kind (threshold or
  proposal) and message. Threshold alerts carry notify=true (worth an OS
  notification). Proposals carry a `proposal` payload — either
  set_target(minutes) or generate_capability(description) — and their ids
  are date-scoped so a dismissal lasts the day, not forever.  
<a name="accept"></a>

## accept()
Apply an accepted proposal. Returns a user-facing confirmation string.

**Kind**: global function  
<a name="pertEstimate"></a>

## pertEstimate()
PERT three-point estimates derived from a single duration. Students won't
enter optimistic/pessimistic values by hand, so we derive them with a
documented heuristic: O = 0.75·M, P = 1.5·M (delays are likelier and
larger than windfalls — the asymmetry is deliberate).

**Kind**: global function  
<a name="normalCdf"></a>

## normalCdf()
Standard normal CDF via the Abramowitz–Stegun erf approximation (|ε| < 1.5e-7).

**Kind**: global function  
<a name="cpm"></a>

## cpm(tasks) ⇒ <code>Object</code>
CPM forward/backward pass over a task graph.

**Kind**: global function  
**Returns**: <code>Object</code> - Each task gains earlyStart/earlyFinish/lateStart/lateFinish/slack/isCritical.  

| Param | Type | Description |
| --- | --- | --- |
| tasks | <code>Array.&lt;{id: string, name: string, days: number, deps: Array.&lt;string&gt;}&gt;</code> | deps reference other tasks' ids; unknown ids are ignored. Assumes the   graph is acyclic — run the scheduler's cycle check first. |

<a name="deadlineProbability"></a>

## deadlineProbability() ⇒
Probability of finishing the critical path within `availableDays`,
treating the path duration as normal with PERT mean/variance per task
(central limit over the chain — the classical PERT assumption).

**Kind**: global function  
**Returns**: probability in [0, 1], or null when there is no slack to measure
  (no critical tasks or zero variance).  
<a name="spi"></a>

## spi()
Student EVM — schedule side only, effort in days.
PV: effort that should be complete by today (tasks whose end date passed).
EV: effort of tasks actually marked done.
SPI = EV / PV; < 1 means behind plan. Null when nothing was planned yet.

**Kind**: global function  
<a name="discover"></a>

## discover()
Find, download, and cache a spec. Returns { spec, specUrl }.

**Kind**: global function  
<a name="specToTools"></a>

## specToTools()
Convert spec operations into the shared tool format.

**Kind**: global function  
<a name="execute"></a>

## execute()
Execute one discovered operation against the live API.

**Kind**: global function  
<a name="taskDays"></a>

## taskDays()
Days a task spans, from its dates (Notion has no estimate field).

**Kind**: global function  
<a name="computeTimeline"></a>

## computeTimeline()
Dependency-ordered timeline; null when no task declares dependencies.

**Kind**: global function  
<a name="gatherContext"></a>

## gatherContext()
Build the LLM context from every configured connector. Context failures
degrade to warnings — a dead integration never blocks planning.

**Kind**: global function  
<a name="computeMetrics"></a>

## computeMetrics()
Deterministic CPM/PERT/EVM summary for the LLM: which tasks are critical
vs. slack-bearing, the deadline probability, and schedule performance.
Only computed when the dependency graph is acyclic (computeTimeline passed).

**Kind**: global function  
<a name="generatePlan"></a>

## generatePlan()
Report → plan: gather context, activate matching capabilities, call the
LLM, and drop any action naming a tool that does not exist (the model must
not invent tools — dropped ones surface as a warning).

**Kind**: global function  
<a name="executePlan"></a>

## executePlan()
Run every confirmed action sequentially; each result is {success, message, label}.

**Kind**: global function  
<a name="getTaskTimeline"></a>

## getTaskTimeline(tasks) ⇒ <code>Object</code>
**Kind**: global function  
**Returns**: <code>Object</code> - timeline[d] = expanded-node ids scheduled on day d;
  taskParts[nodeId] = index of the original task a node belongs to.
  hasCycle: true when the graph could not be fully ordered — the timeline
  then covers only the acyclic portion; callers must warn, not trust it.  

| Param | Type | Description |
| --- | --- | --- |
| tasks | <code>Array.&lt;{name: string, deps: Array.&lt;number&gt;, days: number}&gt;</code> | deps are indices into the same array; out-of-range indices are ignored. |

<a name="timelineToNames"></a>

## timelineToNames()
Human-readable timeline for LLM context: original task names per day,
deduplicated (a 3-day task appears on each of its 3 days, once per day).

**Kind**: global function  
<a name="notifyCoachAlerts"></a>

## notifyCoachAlerts()
Hourly negative-reinforcement pass: threshold alerts become OS notifications.

**Kind**: global function  
<a name="getSettings"></a>

## getSettings()
Settings, normalized: electron-store persists across schema changes, so a
store written by an older version may lack sections. Missing sections fall
back to defaults instead of crashing readers.

**Kind**: global function  
<a name="saveSettings"></a>

## saveSettings()
Merge a partial settings object into the stored one, one section deep.
A save of `{connectors: {...}}` never wipes `llm` — but note each section
is replaced wholesale, so callers must send complete sections.

**Kind**: global function  
<a name="getProductivity"></a>

## getProductivity()
Daily records, most recent first; each holds date, focusMinutes, target, met.

**Kind**: global function  
<a name="recordToday"></a>

## recordToday()
Upsert today's record (one per date — repeated coach checks refresh it,
they never duplicate it).

**Kind**: global function  
<a name="isFirstLaunch"></a>

## isFirstLaunch()
True exactly once: the very first run shows the window; later runs start in the tray.

**Kind**: global function  
<a name="installDesktopFile"></a>

## installDesktopFile()
On Linux (Wayland) the dock icon only resolves through a .desktop file,
so we install one pointing at the current executable on every launch.

**Kind**: global function  
<a name="create"></a>

## create()
Build the whole shell: overlay window (right edge, 55% height), tray,
shortcut. Call once from app.whenReady().

**Kind**: global function  
<a name="Capability"></a>

## Capability : <code>object</code>
Capability registry — user-programmable behavior.

A capability is a small JS file that teaches HALeph a workflow: WHEN a
situation applies (`shouldActivate`) and WHAT to do about it
(`instructions`, injected into the LLM's system prompt). The file names the
connectors and tools to use; the AI decides the concrete changes per case.
This is the n8n-like layer, except the branching logic is the model.

Files load from `<userData>/capabilities/` — the user's own, editable at
any time. HALeph ships with NO capabilities: only the connectors and the
generator exist out of the box; every capability is user-added or
user-approved generated code.

THE CAPABILITY CONTRACT — a file must `module.exports` at least:

**Kind**: global typedef  
**Warning**: Capability files are require()d: they run with full Node access,
same trust level as any code the user installs. Only the user's own machine
and own files — but generated files are still saved disabled-by-review
(the user confirms before they run; see generator.js).  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| name | <code>string</code> | Unique id (also the enable/disable key). |
| displayName | <code>string</code> | Human label for the settings UI. |
| description | <code>string</code> | One line: what this capability automates. |
| requiredConnectors | <code>Array.&lt;string&gt;</code> | Connector names that must be                                  configured; otherwise the capability is                                  skipped silently. |
| instructions | <code>string</code> | Spanish prompt block: the workflow, naming                                  the exact connector tools to use. |
| [shouldActivate] | <code>function</code> | (report, context) -> bool. Default:                                  always active. Keep it cheap and sync. |
| [enabledByDefault] | <code>boolean</code> | Default true; examples set false. |

<a name="Connector"></a>

## Connector : <code>object</code>
Connector registry — the single seam between the planner/executor
and every integration.

DYNAMIC LOADING: at startup this file scans its own directory and registers
every module that satisfies the connector contract below. Adding an
integration is therefore one file — no list to edit, no other code touched.
Auto-discovered OpenAPI connectors join at runtime from settings.customApis.

THE CONNECTOR CONTRACT — a module in this directory is a connector iff it
exports at least:

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| name | <code>string</code> | Unique id, e.g. "notion". Also the key                                   under settings.connectors where its                                   credentials live. |
| displayName | <code>string</code> | Human label for the settings UI. |
| authFields | <code>Array.&lt;Object&gt;</code> | Credential fields the settings UI                                   must render; each has key, label and an                                   optional secret flag (=> password input). |
| tools | <code>Array</code> | Plan-executable tools (OpenAI function                                   format). May be empty for context-only                                   connectors like Rize. |
| execute | <code>function</code> | (toolName, params, settings) -> {success, message} |
| isConfigured | <code>function</code> | (settings) -> bool |
| [gatherContext] | <code>function</code> | (settings) -> Promise<object|null>.                                   Optional: a fragment merged into the LLM                                   context (e.g. {tareas: [...]}); must throw                                   on failure — the planner converts that                                   into a plan warning, never a crash. |

