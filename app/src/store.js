/**
 * @file Local persistence — the only module that touches electron-store.
 *
 * Holds four kinds of state:
 *  - settings: LLM choice + per-connector credentials (shaped by each
 *    connector's `authFields` — the indirection that lets the settings UI
 *    render inputs for any connector without UI changes).
 *  - history: executed plans (the Historial page).
 *  - productivity: one record per day of local productivity data — HALeph's
 *    own log, distinct from what Rize reports live. The coach and planner
 *    read it recency-weighted.
 *  - coach: the progressive-overload state (current target, dismissals).
 *
 * Everything is plain JSON in the OS user-data directory. Tokens are NOT
 * encrypted at rest; treat the user-data dir as sensitive.
 */
const Store = require('electron-store')

const DEFAULT_SETTINGS = {
  llm: {
    provider: 'ollama',                     // 'ollama' | 'claude'
    model: 'qwen2.5:7b',
    baseUrl: 'http://localhost:11434/v1',   // Ollama's OpenAI-compatible endpoint
    anthropicKey: ''
  },
  // Per-connector credentials: { notion: {token, tasksDbId}, rize: {apiKey}, ... }
  connectors: {},
  // Auto-discovered APIs: { name, baseUrl, specUrl, authHeader }
  customApis: [],
  capabilities: {
    enabled: {},              // name -> bool; absent = capability's own default
    dismissedSuggestions: []  // suggestion ids the user rejected
  }
}

const DEFAULT_COACH = {
  // Daily focus-minutes target. Starts deliberately low (atomic-habits:
  // form the habit first); the coach proposes raising it progressively.
  targetFocusMinutes: 60,
  targetSetAt: null,          // ISO date of the last target change
  dismissed: []               // proposal ids the user rejected (kept small)
}

const store = new Store({
  defaults: {
    settings: DEFAULT_SETTINGS,
    history: [],
    productivity: [],
    coach: DEFAULT_COACH,
    hasLaunched: false
  }
})

// ── Settings ─────────────────────────────────────────────────────────────────

/**
 * Settings, normalized: electron-store persists across schema changes, so a
 * store written by an older version may lack sections. Missing sections fall
 * back to defaults instead of crashing readers.
 */
function getSettings() {
  const s = store.get('settings') || {}
  return {
    llm: { ...DEFAULT_SETTINGS.llm, ...s.llm },
    connectors: s.connectors || {},
    customApis: s.customApis || [],
    capabilities: { ...DEFAULT_SETTINGS.capabilities, ...s.capabilities }
  }
}

/**
 * Merge a partial settings object into the stored one, one section deep.
 * A save of `{connectors: {...}}` never wipes `llm` — but note each section
 * is replaced wholesale, so callers must send complete sections.
 */
function saveSettings(patch) {
  const merged = { ...getSettings() }
  for (const [key, value] of Object.entries(patch || {})) {
    merged[key] = Array.isArray(value) ? value : { ...merged[key], ...value }
  }
  store.set('settings', merged)
  return merged
}

// ── History ──────────────────────────────────────────────────────────────────

const HISTORY_LIMIT = 200

const getHistory = () => store.get('history')

function addHistoryEntry(entry) {
  const h = store.get('history')
  h.unshift({ ...entry, timestamp: Date.now() })
  if (h.length > HISTORY_LIMIT) h.length = HISTORY_LIMIT
  store.set('history', h)
}

const clearHistory = () => store.set('history', [])

// ── Productivity log (HALeph's own, not Rize's) ──────────────────────────────

const PRODUCTIVITY_LIMIT = 365

/** Daily records, most recent first; each holds date, focusMinutes, target, met. */
const getProductivity = () => store.get('productivity')

/**
 * Upsert today's record (one per date — repeated coach checks refresh it,
 * they never duplicate it).
 */
function recordToday({ focusMinutes, target }) {
  const date = new Date().toISOString().slice(0, 10)
  const all = store.get('productivity').filter(r => r.date !== date)
  all.unshift({ date, focusMinutes, target, met: focusMinutes >= target })
  if (all.length > PRODUCTIVITY_LIMIT) all.length = PRODUCTIVITY_LIMIT
  store.set('productivity', all)
}

// ── Coach state ──────────────────────────────────────────────────────────────

const getCoach = () => ({ ...DEFAULT_COACH, ...store.get('coach') })

function setCoachTarget(minutes) {
  const coach = getCoach()
  coach.targetFocusMinutes = Math.max(15, Math.round(minutes))
  coach.targetSetAt = new Date().toISOString().slice(0, 10)
  store.set('coach', coach)
  return coach
}

function dismissCoachProposal(id) {
  const coach = getCoach()
  coach.dismissed = [...new Set([...coach.dismissed, id])].slice(-50)
  store.set('coach', coach)
}

// ── First launch (tray-first behavior) ───────────────────────────────────────

/** True exactly once: the very first run shows the window; later runs start in the tray. */
function isFirstLaunch() {
  const first = !store.get('hasLaunched')
  if (first) store.set('hasLaunched', true)
  return first
}

module.exports = {
  getSettings, saveSettings,
  getHistory, addHistoryEntry, clearHistory,
  getProductivity, recordToday,
  getCoach, setCoachTarget, dismissCoachProposal,
  isFirstLaunch
}
