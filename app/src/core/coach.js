/**
 * @file Productivity coach — turns Rize data + HALeph's local productivity
 * log into alerts and proposals. All logic here is deterministic and
 * hard-coded; the LLM plays no part in the decisions (it may later phrase
 * capability descriptions, nothing more).
 *
 * Two behaviors, by design (student-centered):
 *  - NEGATIVE REINFORCEMENT (deliberately absent from Rize itself): when
 *    today's focus minutes run below the session target, HALeph says so —
 *    an OS notification from the hourly check, a warn card in the feed.
 *  - PROGRESSIVE OVERLOAD (Atomic Habits): the daily target starts low and
 *    moves in small steps. New habit or repeated misses → propose lowering;
 *    consistent hits → propose ~15% more; near-term task pile-up → propose a
 *    temporarily heavier day. Every target change is a proposal the user
 *    accepts or rejects — the coach never moves the target by itself.
 *
 * Recency weighting: capacity is estimated from the local log with
 * exponential decay (0.9^age-in-days), so all history counts but recent
 * days dominate — this is the "how hard can the user be pushed" input.
 */
const store = require('../store')
const connectors = require('../connectors/registry')

/** Tuning constants — one place, all documented by their names. */
const RECENCY_DECAY = 0.9
const RAISE_AFTER_HITS = 5        // hits within the last 7 recorded days
const LOWER_AFTER_MISSES = 3      // misses within the last 5 recorded days
const RAISE_FACTOR = 1.15
const LOWER_FACTOR = 0.85
const PILEUP_TASK_COUNT = 4       // tasks due within PILEUP_WINDOW_DAYS
const PILEUP_WINDOW_DAYS = 3
const PILEUP_FACTOR = 1.25
const NEW_HABIT_DAYS = 5          // fewer records than this = habit still forming

/** Exponentially-weighted average of logged focus minutes (recent counts more). */
function weightedCapacity(records) {
  if (!records.length) return null
  const today = Date.now()
  let sum = 0, weightSum = 0
  for (const r of records) {
    const age = Math.max(0, (today - new Date(r.date)) / 86400e3)
    const w = RECENCY_DECAY ** age
    sum += w * r.focusMinutes
    weightSum += w
  }
  return sum / weightSum
}

/** Today's focus minutes according to Rize (summary covers the last day). */
async function todayFocusMinutes(settings) {
  const rize = connectors.get('rize')
  if (!rize?.isConfigured(settings)) return null
  const summary = await rize.productivitySummary(settings, 1)
  return summary.minutesByType?.focus ?? 0
}

/** Rize's biggest non-focus time sinks over the last week, largest first. */
async function biggestTimeLosses(settings) {
  const rize = connectors.get('rize')
  if (!rize?.isConfigured(settings)) return []
  const summary = await rize.productivitySummary(settings, 7)
  return Object.entries(summary.minutesByType || {})
    .filter(([type]) => !/focus|work/i.test(type))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([type, minutes]) => ({ type, minutes }))
}

/** Notion tasks due within the pile-up window (workload pressure signal). */
async function upcomingTaskCount(settings) {
  const notion = connectors.get('notion')
  if (!notion?.isConfigured(settings)) return 0
  const tasks = await notion.listTasks(settings)
  const limit = new Date(Date.now() + PILEUP_WINDOW_DAYS * 86400e3).toISOString().slice(0, 10)
  const today = new Date().toISOString().slice(0, 10)
  return tasks.filter(t => {
    const due = (t.end || t.start || '').slice(0, 10)
    return due && due >= today && due <= limit
  }).length
}

/**
 * Run every check and return alerts for the UI. Never throws: with Rize
 * unreachable it returns whatever could be computed (possibly []).
 *
 * @returns {Promise<Array<Object>>} Alerts with id, kind (threshold or
 *   proposal) and message. Threshold alerts carry notify=true (worth an OS
 *   notification). Proposals carry a `proposal` payload — either
 *   set_target(minutes) or generate_capability(description) — and their ids
 *   are date-scoped so a dismissal lasts the day, not forever.
 */
async function check(settings) {
  const alerts = []
  const coach = store.getCoach()
  const target = coach.targetFocusMinutes
  const todayISO = new Date().toISOString().slice(0, 10)
  const dismissed = new Set(coach.dismissed)
  const propose = (id, message, proposal) => {
    if (!dismissed.has(id)) alerts.push({ id, kind: 'proposal', message, proposal })
  }

  let focusToday = null
  try { focusToday = await todayFocusMinutes(settings) } catch { /* Rize offline */ }

  if (focusToday !== null) {
    store.recordToday({ focusMinutes: focusToday, target })

    // a) Negative reinforcement — under target while the day is in play.
    if (focusToday < target) {
      alerts.push({
        id: `threshold-${todayISO}`,
        kind: 'threshold',
        notify: true,
        message: `Foco de hoy: ${Math.round(focusToday)} min de ${target} min objetivo. Faltan ${Math.round(target - focusToday)} min.`
      })
    }
  }

  // b) Progressive overload over the local log.
  const records = store.getProductivity()
  const capacity = weightedCapacity(records)

  if (records.length > 0 && records.length < NEW_HABIT_DAYS && capacity !== null && target > capacity * 1.5) {
    // Habit still forming and the target is far above demonstrated capacity.
    const suggested = Math.max(15, Math.round(capacity * 1.1))
    propose(`lower-newhabit-${todayISO}`,
      `El hábito es nuevo y el objetivo (${target} min) está lejos de tu capacidad reciente (~${Math.round(capacity)} min). Mejor consolidar primero.`,
      { type: 'set_target', minutes: suggested })
  } else {
    const recent7 = records.slice(0, 7)
    const recent5 = records.slice(0, 5)
    if (recent7.filter(r => r.met).length >= RAISE_AFTER_HITS) {
      propose(`raise-${todayISO}`,
        `Cumpliste el objetivo ${recent7.filter(r => r.met).length} de los últimos ${recent7.length} días. Carga progresiva: subir a ${Math.round(target * RAISE_FACTOR)} min/día.`,
        { type: 'set_target', minutes: target * RAISE_FACTOR })
    } else if (recent5.length >= LOWER_AFTER_MISSES && recent5.filter(r => !r.met).length >= LOWER_AFTER_MISSES) {
      propose(`lower-${todayISO}`,
        `No llegaste al objetivo ${recent5.filter(r => !r.met).length} de los últimos ${recent5.length} días. Bajar a ${Math.round(target * LOWER_FACTOR)} min/día sostiene el hábito.`,
        { type: 'set_target', minutes: target * LOWER_FACTOR })
    }
  }

  // Workload pressure: many tasks due soon → propose a heavier day now.
  try {
    const pileup = await upcomingTaskCount(settings)
    if (pileup >= PILEUP_TASK_COUNT) {
      propose(`pileup-${todayISO}`,
        `Hay ${pileup} tareas con fecha en los próximos ${PILEUP_WINDOW_DAYS} días. Proponer jornada intensiva: ${Math.round(target * PILEUP_FACTOR)} min de foco por día hasta pasar el pico.`,
        { type: 'set_target', minutes: target * PILEUP_FACTOR })
    }
  } catch { /* Notion offline */ }

  // Workflow improvement from the biggest time losses.
  try {
    const losses = await biggestTimeLosses(settings)
    if (losses.length && losses[0].minutes >= 120) {
      const { type, minutes } = losses[0]
      propose(`loss-${type}-${todayISO}`,
        `Tu mayor fuga de tiempo esta semana fue "${type}" (${Math.round(minutes)} min). HALeph puede vigilarla como capacidad.`,
        {
          type: 'generate_capability',
          description: `Cuando el contexto de productividad muestre más de ${Math.round(minutes / 7)} minutos diarios de tipo "${type}", ` +
            `incluir en el plan un warning señalándolo y priorizar mover las tareas de Notion con fecha próxima a horarios de mayor foco.`
        })
    }
  } catch { /* Rize offline */ }

  return alerts
}

/** Apply an accepted proposal. Returns a user-facing confirmation string. */
async function accept(proposal, settings) {
  if (proposal.type === 'set_target') {
    const coach = store.setCoachTarget(proposal.minutes)
    return `Objetivo actualizado: ${coach.targetFocusMinutes} min de foco por día`
  }
  if (proposal.type === 'generate_capability') {
    const generator = require('../capabilities/generator')
    const r = await generator.generate(proposal.description, settings)
    return `Capacidad "${r.name}" creada — revisala y activala en Configuración`
  }
  throw new Error(`Propuesta desconocida: ${proposal.type}`)
}

module.exports = { check, accept, weightedCapacity }
