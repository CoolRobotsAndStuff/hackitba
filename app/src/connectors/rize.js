/**
 * @file Rize connector — productivity data via Rize's GraphQL API.
 *
 * Read-only by design: it enriches the planner's context (real time-tracking
 * data replaces the old Pomodoro/ActivityWatch ideas) and exposes no
 * plan-executable tools. Auth is "Authorization: Bearer <key>", verified
 * against docs.rize.io/graphql-api/graphql-auth.
 */
const ENDPOINT = 'https://api.rize.io/api/v1/graphql'

const cfg = settings => settings.connectors.rize || {}

/**
 * Rize's public docs only show project queries verbatim; the full schema
 * lives in their playground (https://api.rize.io/api/v1/graphiql). If this
 * query drifts from the real schema, fix it there and paste it back here —
 * gql() surfaces the server's own error message when a field is wrong.
 */
const SUMMARY_QUERY = `
query HalephSummary($startTime: ISO8601DateTime!, $endTime: ISO8601DateTime!) {
  sessions(startTime: $startTime, endTime: $endTime) {
    edges { node { title type startTime endTime } }
  }
}`

async function gql(apiKey, query, variables) {
  const resp = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ query, variables })
  })
  const data = await resp.json()
  if (!resp.ok || data.errors) {
    throw new Error(`Rize: ${data.errors?.[0]?.message || `HTTP ${resp.status}`}`)
  }
  return data.data
}

/** Verified query from Rize's docs — used to validate the API key. */
const validateKey = apiKey =>
  gql(apiKey, 'query CurrentUser { currentUser { email } }').then(d => d.currentUser.email)

/**
 * Work-session minutes for the last `days` days, grouped by session type.
 * @throws on network/schema errors — the planner converts that into a warning.
 */
async function productivitySummary(settings, days = 7) {
  const endTime = new Date().toISOString()
  const startTime = new Date(Date.now() - days * 86400e3).toISOString()
  const data = await gql(cfg(settings).apiKey, SUMMARY_QUERY, { startTime, endTime })
  const byType = {}
  for (const { node } of data.sessions.edges) {
    const mins = (new Date(node.endTime) - new Date(node.startTime)) / 60000
    byType[node.type] = (byType[node.type] || 0) + Math.round(mins)
  }
  return { days, minutesByType: byType, sessionCount: data.sessions.edges.length }
}

// ── Connector contract ───────────────────────────────────────────────────────

const name = 'rize'
const displayName = 'Rize'

const authFields = [
  { key: 'apiKey', label: 'API key (Rize → Settings → API)', secret: true }
]

const tools = []   // context-only: capabilities may still reference Rize data in instructions

async function execute(toolName) {
  throw new Error(`Rize no expone tools ejecutables (${toolName})`)
}

const isConfigured = settings => Boolean(cfg(settings).apiKey)

const gatherContext = async settings => ({ productividad: await productivitySummary(settings) })

module.exports = { name, displayName, authFields, tools, execute, isConfigured, gatherContext, validateKey }
