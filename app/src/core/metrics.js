/**
 * @file Hard-coded planning mathematics — CPM, PERT and a student-adapted
 * EVM. The scheduler (scheduler.js) answers "in what order"; this module
 * answers "how tight is it": which tasks have slack, how likely the deadline
 * is, and whether actual progress lags the plan. All of it is deterministic —
 * these numbers feed the LLM as context, they are never asked *from* it.
 *
 * Student framing throughout (per project decision): effort is measured in
 * days, not money; EVM keeps only the schedule side (SPI), since students
 * have no cost data.
 */

/**
 * PERT three-point estimates derived from a single duration. Students won't
 * enter optimistic/pessimistic values by hand, so we derive them with a
 * documented heuristic: O = 0.75·M, P = 1.5·M (delays are likelier and
 * larger than windfalls — the asymmetry is deliberate).
 */
function pertEstimate(days) {
  const M = days, O = 0.75 * days, P = 1.5 * days
  return {
    expected: (O + 4 * M + P) / 6,
    variance: ((P - O) / 6) ** 2
  }
}

/** Standard normal CDF via the Abramowitz–Stegun erf approximation (|ε| < 1.5e-7). */
function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z))
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z)
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
}

/**
 * CPM forward/backward pass over a task graph.
 *
 * @param {Array<{id: string, name: string, days: number, deps: string[]}>} tasks
 *   deps reference other tasks' ids; unknown ids are ignored. Assumes the
 *   graph is acyclic — run the scheduler's cycle check first.
 * @returns {{tasks: Array, criticalPath: string[], projectDays: number}}
 *   Each task gains earlyStart/earlyFinish/lateStart/lateFinish/slack/isCritical.
 */
function cpm(tasks) {
  const byId = new Map(tasks.map(t => [t.id, { ...t, deps: (t.deps || []).filter(d => byIdHas(tasks, d)) }]))

  // Forward pass in dependency order (memoized DFS — graph is small and acyclic).
  const ef = new Map()
  function earlyFinish(id) {
    if (ef.has(id)) return ef.get(id)
    const t = byId.get(id)
    const es = Math.max(0, ...t.deps.map(earlyFinish))
    t.earlyStart = es
    t.earlyFinish = es + t.days
    ef.set(id, t.earlyFinish)
    return t.earlyFinish
  }
  byId.forEach((_, id) => earlyFinish(id))
  const projectDays = Math.max(0, ...[...byId.values()].map(t => t.earlyFinish))

  // Backward pass: lateFinish = min(lateStart of dependents), project end for sinks.
  const dependents = new Map([...byId.keys()].map(id => [id, []]))
  byId.forEach(t => t.deps.forEach(d => dependents.get(d).push(t.id)))
  const lf = new Map()
  function lateFinish(id) {
    if (lf.has(id)) return lf.get(id)
    const t = byId.get(id)
    const deps = dependents.get(id)
    const value = deps.length === 0
      ? projectDays
      : Math.min(...deps.map(d => { lateFinish(d); return byId.get(d).lateStart }))
    t.lateFinish = value
    t.lateStart = value - t.days
    t.slack = t.lateStart - t.earlyStart
    t.isCritical = t.slack < 1e-9
    lf.set(id, value)
    return value
  }
  byId.forEach((_, id) => lateFinish(id))

  const enriched = [...byId.values()]
  return {
    tasks: enriched,
    criticalPath: enriched.filter(t => t.isCritical).map(t => t.name),
    projectDays
  }
}

const byIdHas = (tasks, id) => tasks.some(t => t.id === id)

/**
 * Probability of finishing the critical path within `availableDays`,
 * treating the path duration as normal with PERT mean/variance per task
 * (central limit over the chain — the classical PERT assumption).
 * @returns probability in [0, 1], or null when there is no slack to measure
 *   (no critical tasks or zero variance).
 */
function deadlineProbability(cpmResult, availableDays) {
  const critical = cpmResult.tasks.filter(t => t.isCritical)
  if (!critical.length) return null
  let mean = 0, variance = 0
  for (const t of critical) {
    const e = pertEstimate(t.days)
    mean += e.expected
    variance += e.variance
  }
  if (variance === 0) return availableDays >= mean ? 1 : 0
  return normalCdf((availableDays - mean) / Math.sqrt(variance))
}

/**
 * Student EVM — schedule side only, effort in days.
 * PV: effort that should be complete by today (tasks whose end date passed).
 * EV: effort of tasks actually marked done.
 * SPI = EV / PV; < 1 means behind plan. Null when nothing was planned yet.
 */
function spi(tasks, doneStatuses = ['done', 'completada', 'completado', 'listo', 'hecho']) {
  const today = new Date().toISOString().slice(0, 10)
  let pv = 0, ev = 0
  for (const t of tasks) {
    const days = t.days || 1
    if (t.end && t.end.slice(0, 10) <= today) pv += days
    if (t.status && doneStatuses.includes(t.status.toLowerCase())) ev += days
  }
  return pv === 0 ? null : ev / pv
}

module.exports = { pertEstimate, normalCdf, cpm, deadlineProbability, spi }
