/**
 * @file The complete IPC surface — every channel the renderer can invoke.
 * Must stay in 1:1 lockstep with preload.js: a channel added here without its
 * preload counterpart is unreachable, and vice versa is a silent no-op.
 *
 * Convention: handlers never throw across the boundary — expected failures
 * come back as {error} (plan:generate, capabilities:generate) or per-item
 * {success:false}; only programmer errors escape.
 */
const { ipcMain, shell } = require('electron')

const store = require('./store')
const planner = require('./core/planner')
const coach = require('./core/coach')
const connectors = require('./connectors/registry')
const openapi = require('./core/openapi')
const capabilities = require('./capabilities/registry')
const generator = require('./capabilities/generator')

function register({ hideOverlay }) {
  ipcMain.on('hide-overlay', hideOverlay)

  // ── Planning ──
  ipcMain.handle('plan:generate', async (_, userInput) => {
    try {
      return await planner.generatePlan(userInput, store.getSettings())
    } catch (e) {
      return { error: e.message }
    }
  })

  ipcMain.handle('plan:execute', async (_, { report, summary, actions }) => {
    const results = await planner.executePlan(actions, store.getSettings())
    store.addHistoryEntry({ report, summary, actions, results })
    return { results }
  })

  // ── Settings & history ──
  ipcMain.handle('settings:get', () => store.getSettings())
  ipcMain.handle('settings:save', (_, patch) => store.saveSettings(patch))
  ipcMain.handle('history:get', () => store.getHistory())
  ipcMain.handle('history:clear', () => { store.clearHistory(); return true })

  // ── Connectors ──
  // Field metadata so the settings UI renders credential inputs for ANY
  // connector — a new connector file needs zero UI changes.
  ipcMain.handle('connectors:fields', () => connectors.describeAll())

  ipcMain.handle('connectors:status', async () => {
    const settings = store.getSettings()
    const s = connectors.status(settings)
    try {
      const resp = await fetch(`${settings.llm.baseUrl.replace(/\/$/, '')}/models`,
        { signal: AbortSignal.timeout(1500) })
      s.llm = resp.ok
    } catch { s.llm = false }
    s.llmProvider = settings.llm.provider
    return s
  })

  ipcMain.handle('openapi:discover', async (_, { name, baseUrl, specUrl, authHeader }) => {
    const clean = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
    const { spec, specUrl: found } = await openapi.discover(clean, baseUrl, specUrl)
    const tools = openapi.specToTools(spec, clean)
    const settings = store.getSettings()
    const apis = (settings.customApis || []).filter(a => a.name !== clean)
    apis.push({ name: clean, baseUrl, specUrl: found, authHeader: authHeader || '' })
    store.saveSettings({ customApis: apis })
    return { name: clean, toolCount: tools.length, tools: tools.map(t => t.name) }
  })

  // ── Capabilities ──
  ipcMain.handle('capabilities:list', () => capabilities.describeAll(store.getSettings()))

  ipcMain.handle('capabilities:toggle', (_, { name, enabled }) => {
    const settings = store.getSettings()
    store.saveSettings({ capabilities: { ...settings.capabilities, enabled: { ...settings.capabilities.enabled, [name]: enabled } } })
    return true
  })

  ipcMain.handle('capabilities:generate', async (_, description) => {
    try {
      return await generator.generate(description, store.getSettings())
    } catch (e) {
      return { error: e.message }
    }
  })

  ipcMain.handle('capabilities:openFolder', () => shell.openPath(capabilities.userDir()))

  ipcMain.handle('capabilities:suggestion', () =>
    generator.suggestFromHistory(store.getHistory(), store.getSettings()))

  ipcMain.handle('capabilities:dismissSuggestion', (_, id) => {
    const settings = store.getSettings()
    const dismissed = [...settings.capabilities.dismissedSuggestions, id]
    store.saveSettings({ capabilities: { ...settings.capabilities, dismissedSuggestions: dismissed } })
    return true
  })

  // ── Productivity coach ──
  ipcMain.handle('coach:check', async () => {
    try { return await coach.check(store.getSettings()) } catch { return [] }
  })

  ipcMain.handle('coach:accept', async (_, proposal) => {
    try { return { message: await coach.accept(proposal, store.getSettings()) } }
    catch (e) { return { error: e.message } }
  })

  ipcMain.handle('coach:dismiss', (_, id) => { store.dismissCoachProposal(id); return true })

  ipcMain.handle('productivity:get', () =>
    ({ records: store.getProductivity(), coach: store.getCoach() }))
}

module.exports = { register }
