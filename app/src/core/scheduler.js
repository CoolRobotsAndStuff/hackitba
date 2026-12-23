/**
 * @file Dependency scheduling (JS port of the original Python DAG code).
 *
 * Multi-day tasks are expanded into chains of one-day nodes; each node's day
 * is its longest-path depth from the dependency roots. The result is a
 * day-by-day timeline that respects every "blocked by" edge.
 */

/**
 * @param {Array<{name: string, deps: number[], days: number}>} tasks
 *   deps are indices into the same array; out-of-range indices are ignored.
 * @returns {{timeline: number[][], taskParts: number[], hasCycle: boolean}}
 *   timeline[d] = expanded-node ids scheduled on day d;
 *   taskParts[nodeId] = index of the original task a node belongs to.
 *   hasCycle: true when the graph could not be fully ordered — the timeline
 *   then covers only the acyclic portion; callers must warn, not trust it.
 */
function getTaskTimeline(tasks) {
  // Expand: task i of N days becomes a chain i -> c1 -> ... -> c(N-1) -> deps.
  // adj[u] lists the nodes u must wait for (its prerequisites).
  const adj = tasks.map(() => null)
  const taskParts = tasks.map((_, i) => i)
  let next = tasks.length

  tasks.forEach((t, i) => {
    const days = Math.max(1, Math.round(t.days || 1))
    const deps = (t.deps || []).filter(d => d >= 0 && d < tasks.length)
    if (days === 1) { adj[i] = deps; return }
    adj[i] = [next]
    for (let d = 0; d < days - 2; d++) {
      adj.push([next + 1]); taskParts.push(i); next++
    }
    adj.push(deps); taskParts.push(i); next++
  })

  // Invert (prerequisite -> dependent), then layer by longest path from roots.
  const n = adj.length
  const inv = Array.from({ length: n }, () => [])
  adj.forEach((prereqs, u) => prereqs.forEach(v => inv[v].push(u)))

  const indeg = new Array(n).fill(0)
  inv.forEach(list => list.forEach(v => indeg[v]++))

  const depth = new Array(n).fill(0)
  const queue = []
  indeg.forEach((d, i) => { if (d === 0) queue.push(i) })
  let visited = 0
  while (queue.length) {
    const u = queue.shift()
    visited++
    for (const v of inv[u]) {
      depth[v] = Math.max(depth[v], depth[u] + 1)
      if (--indeg[v] === 0) queue.push(v)
    }
  }

  const timeline = Array.from({ length: Math.max(...depth) + 1 }, () => [])
  depth.forEach((d, node) => timeline[d].push(node))
  return { timeline, taskParts, hasCycle: visited < n }
}

/**
 * Human-readable timeline for LLM context: original task names per day,
 * deduplicated (a 3-day task appears on each of its 3 days, once per day).
 */
function timelineToNames(tasks, { timeline, taskParts }) {
  return timeline.map(nodes => {
    const seen = new Set()
    const names = []
    for (const node of nodes) {
      const t = taskParts[node]
      if (!seen.has(t)) { seen.add(t); names.push(tasks[t].name) }
    }
    return names
  })
}

module.exports = { getTaskTimeline, timelineToNames }
