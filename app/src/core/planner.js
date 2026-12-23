/**
 * @file Planner — orchestrates one report → plan cycle.
 *
 * Connector-agnostic by contract: context is whatever each configured
 * connector's gatherContext() contributes, so a new connector enriches plans
 * without touching this file. One convention couples them: a connector that
 * provides `tareas` ({title, deps, start, end}) feeds the dependency
 * scheduler, whose computed order joins the context as `orden_calculado`.
 */
const connectors = require('../connectors/registry')
const capabilities = require('../capabilities/registry')
const llm = require('../ai')
const { getTaskTimeline, timelineToNames } = require('./scheduler')
const metrics = require('./metrics')

/** Days a task spans, from its dates (Notion has no estimate field). */
function taskDays(task) {
  if (task.start && task.end) {
    const span = (new Date(task.end) - new Date(task.start)) / 86400e3 + 1
    return Math.min(10, Math.max(1, Math.round(span)))
  }
  return 1
}

/** Dependency-ordered timeline; null when no task declares dependencies. */
function computeTimeline(tasks) {
  if (!tasks.some(t => t.deps?.length)) return null
  const idToIndex = new Map(tasks.map((t, i) => [t.id, i]))
  const algoTasks = tasks.map(t => ({
    name: t.title,
    deps: (t.deps || []).map(id => idToIndex.get(id)).filter(i => i !== undefined),
    days: taskDays(t)
  }))
  const result = getTaskTimeline(algoTasks)
  if (result.hasCycle) return { error: 'Hay un ciclo de dependencias entre tareas' }
  return timelineToNames(algoTasks, result)
}

/**
 * Build the LLM context from every configured connector. Context failures
 * degrade to warnings — a dead integration never blocks planning.
 */
async function gatherContext(settings) {
  const context = { fecha_actual: new Date().toISOString().slice(0, 10) }
  const warnings = []

  for (const connector of connectors.configured(settings)) {
    if (!connector.gatherContext) continue
    try {
      Object.assign(context, await connector.gatherContext(settings))
    } catch (e) {
      warnings.push(`${connector.displayName}: ${e.message}`)
    }
  }

  if (context.tareas) {
    const timeline = computeTimeline(context.tareas)
    if (timeline?.error) warnings.push(timeline.error)
    else if (timeline) {
      context.orden_calculado = timeline
      context.metricas = computeMetrics(context.tareas)
    }
  }
  return { context, warnings }
}

/**
 * Deterministic CPM/PERT/EVM summary for the LLM: which tasks are critical
 * vs. slack-bearing, the deadline probability, and schedule performance.
 * Only computed when the dependency graph is acyclic (computeTimeline passed).
 */
function computeMetrics(tasks) {
  const cpmTasks = tasks.map(t => ({
    id: t.id, name: t.title, days: taskDays(t), deps: t.deps || []
  }))
  const result = metrics.cpm(cpmTasks)

  const out = {
    camino_critico: result.criticalPath,
    duracion_proyecto_dias: result.projectDays,
    holgura_dias: Object.fromEntries(
      result.tasks.filter(t => !t.isCritical).map(t => [t.name, t.slack]))
  }

  // Deadline probability against the latest due date among the tasks.
  const dueDates = tasks.map(t => t.end || t.start).filter(Boolean).sort()
  if (dueDates.length) {
    const available = (new Date(dueDates[dueDates.length - 1]) - Date.now()) / 86400e3
    const p = metrics.deadlineProbability(result, available)
    if (p !== null) out.prob_cumplir_deadline = Math.round(p * 100) / 100
  }

  const spi = metrics.spi(cpmTasks.map((t, i) => ({ ...t, end: tasks[i].end, status: tasks[i].status })))
  if (spi !== null) out.spi = Math.round(spi * 100) / 100

  return out
}

/**
 * Report → plan: gather context, activate matching capabilities, call the
 * LLM, and drop any action naming a tool that does not exist (the model must
 * not invent tools — dropped ones surface as a warning).
 */
async function generatePlan(userInput, settings) {
  const { context, warnings } = await gatherContext(settings)

  const configuredNames = connectors.configured(settings).map(c => c.name)
  const active = capabilities.activeFor(userInput, context, settings, configuredNames)

  const plan = await llm.generatePlan(
    userInput, context,
    connectors.toolDocs(settings),
    capabilities.instructionBlock(active),
    settings.llm
  )

  const known = new Set(connectors.availableTools(settings).map(t => `${t.connector}/${t.tool.name}`))
  const valid = [], dropped = []
  for (const a of plan.actions) {
    (known.has(`${a.connector}/${a.tool}`) ? valid : dropped).push(a)
  }
  if (dropped.length) {
    warnings.push(`Se descartaron ${dropped.length} acciones con tools inexistentes: ${dropped.map(a => a.tool).join(', ')}`)
  }

  return {
    summary: plan.summary,
    actions: valid,
    warnings: [...warnings, ...plan.warnings],
    activeCapabilities: active.map(c => c.displayName)
  }
}

/** Run every confirmed action sequentially; each result is {success, message, label}. */
async function executePlan(actions, settings) {
  const results = []
  for (const action of actions) {
    const r = await connectors.executeAction(action, settings)
    results.push({ ...r, label: action.label })
  }
  return results
}

module.exports = { generatePlan, executePlan }
