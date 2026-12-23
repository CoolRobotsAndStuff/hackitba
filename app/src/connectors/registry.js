/**
 * @file Connector registry — the single seam between the planner/executor
 * and every integration.
 *
 * DYNAMIC LOADING: at startup this file scans its own directory and registers
 * every module that satisfies the connector contract below. Adding an
 * integration is therefore one file — no list to edit, no other code touched.
 * Auto-discovered OpenAPI connectors join at runtime from settings.customApis.
 *
 * THE CONNECTOR CONTRACT — a module in this directory is a connector iff it
 * exports at least:
 * @typedef {object} Connector
 * @property {string}   name         Unique id, e.g. "notion". Also the key
 *                                   under settings.connectors where its
 *                                   credentials live.
 * @property {string}   displayName  Human label for the settings UI.
 * @property {Array<Object>} authFields  Credential fields the settings UI
 *                                   must render; each has key, label and an
 *                                   optional secret flag (=> password input).
 * @property {Array}    tools        Plan-executable tools (OpenAI function
 *                                   format). May be empty for context-only
 *                                   connectors like Rize.
 * @property {Function} execute      (toolName, params, settings) -> {success, message}
 * @property {Function} isConfigured (settings) -> bool
 * @property {Function} [gatherContext] (settings) -> Promise<object|null>.
 *                                   Optional: a fragment merged into the LLM
 *                                   context (e.g. {tareas: [...]}); must throw
 *                                   on failure — the planner converts that
 *                                   into a plan warning, never a crash.
 */
const fs = require('fs')
const path = require('path')
const openapi = require('../core/openapi')

/** Loaded once at require time; connectors are code, they don't change at runtime. */
const builtin = []
for (const file of fs.readdirSync(__dirname)) {
  if (file === 'registry.js' || !file.endsWith('.js')) continue
  const mod = require(path.join(__dirname, file))
  const isConnector = mod && typeof mod.name === 'string' && Array.isArray(mod.tools) &&
    typeof mod.execute === 'function' && typeof mod.isConfigured === 'function'
  if (isConnector) builtin.push(mod)
  else console.warn(`[connectors] ${file} ignored: does not satisfy the connector contract`)
}

/** Contract metadata the settings UI needs to render credential fields. */
const describeAll = () =>
  builtin.map(({ name, displayName, authFields }) => ({ name, displayName, authFields: authFields || [] }))

const get = name => builtin.find(c => c.name === name)

const configured = settings => builtin.filter(c => c.isConfigured(settings))

/** Tools of every configured connector, builtin and auto-discovered: [{connector, tool}]. */
function availableTools(settings) {
  const result = []
  for (const c of configured(settings)) {
    c.tools.forEach(tool => result.push({ connector: c.name, tool }))
  }
  for (const apiConfig of settings.customApis || []) {
    const spec = openapi.loadCachedSpec(apiConfig.name)
    if (!spec) continue
    openapi.specToTools(spec, apiConfig.name)
      .forEach(tool => result.push({ connector: apiConfig.name, tool }))
  }
  return result
}

/** Plain-text tool documentation injected into the LLM system prompt. */
function toolDocs(settings) {
  return availableTools(settings).map(({ connector, tool }) => {
    const args = Object.entries(tool.parameters.properties || {})
      .map(([n, p]) => `${n}: ${p.description || p.type}`).join(', ')
    return `- connector "${connector}", tool "${tool.name}": ${tool.description} (params: ${args})`
  }).join('\n')
}

/**
 * Execute one plan action. Never throws: integration failures come back as
 * {success: false, message} so one bad action cannot abort a plan.
 */
async function executeAction(action, settings) {
  try {
    const connector = get(action.connector)
    if (connector) return await connector.execute(action.tool, action.params || {}, settings)

    const apiConfig = (settings.customApis || []).find(a => a.name === action.connector)
    if (apiConfig) {
      const spec = openapi.loadCachedSpec(apiConfig.name)
      const tool = spec && openapi.specToTools(spec, apiConfig.name).find(t => t.name === action.tool)
      if (!tool) throw new Error(`Tool no encontrada: ${action.tool}`)
      return await openapi.execute(apiConfig, tool, action.params || {})
    }
    throw new Error(`Conector desconocido: ${action.connector}`)
  } catch (e) {
    return { success: false, message: e.message }
  }
}

/** Configuration snapshot for the status card and settings UI. */
function status(settings) {
  const s = {}
  builtin.forEach(c => { s[c.name] = c.isConfigured(settings) })
  s.customApis = (settings.customApis || []).map(a => a.name)
  return s
}

module.exports = { describeAll, get, configured, availableTools, toolDocs, executeAction, status }
