/**
 * @file Capability registry — user-programmable behavior.
 *
 * A capability is a small JS file that teaches HALeph a workflow: WHEN a
 * situation applies (`shouldActivate`) and WHAT to do about it
 * (`instructions`, injected into the LLM's system prompt). The file names the
 * connectors and tools to use; the AI decides the concrete changes per case.
 * This is the n8n-like layer, except the branching logic is the model.
 *
 * Files load from `<userData>/capabilities/` — the user's own, editable at
 * any time. HALeph ships with NO capabilities: only the connectors and the
 * generator exist out of the box; every capability is user-added or
 * user-approved generated code.
 *
 * THE CAPABILITY CONTRACT — a file must `module.exports` at least:
 * @typedef {object} Capability
 * @property {string} name          Unique id (also the enable/disable key).
 * @property {string} displayName   Human label for the settings UI.
 * @property {string} description   One line: what this capability automates.
 * @property {string[]} requiredConnectors  Connector names that must be
 *                                  configured; otherwise the capability is
 *                                  skipped silently.
 * @property {string} instructions  Spanish prompt block: the workflow, naming
 *                                  the exact connector tools to use.
 * @property {Function} [shouldActivate] (report, context) -> bool. Default:
 *                                  always active. Keep it cheap and sync.
 * @property {boolean} [enabledByDefault]  Default true; examples set false.
 *
 * @warning Capability files are require()d: they run with full Node access,
 * same trust level as any code the user installs. Only the user's own machine
 * and own files — but generated files are still saved disabled-by-review
 * (the user confirms before they run; see generator.js).
 */
const fs = require('fs')
const path = require('path')

/** The user's capability folder, created on first access. */
function userDir() {
  const { app } = require('electron')
  const dir = path.join(app.getPath('userData'), 'capabilities')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const isValid = mod => mod && typeof mod.name === 'string' &&
  typeof mod.instructions === 'string' && Array.isArray(mod.requiredConnectors)

/**
 * Load every capability file fresh (cache-busted so user edits apply on the
 * next report, without restarting the app). Broken files are returned with an
 * `error` so the settings UI can show what failed instead of hiding it.
 * @returns {Array<Object>} Each loaded capability plus its file path; a file
 *   that failed to load carries an error message instead of instructions.
 */
function loadAll() {
  const found = []
  for (const file of fs.readdirSync(userDir())) {
    if (!file.endsWith('.js')) continue
    const full = path.join(userDir(), file)
    try {
      delete require.cache[require.resolve(full)]
      const mod = require(full)
      if (!isValid(mod)) throw new Error('no cumple el contrato de capacidad (name/instructions/requiredConnectors)')
      found.push({ ...mod, file: full })
    } catch (e) {
      found.push({ name: file, displayName: file, description: '', requiredConnectors: [], instructions: '', file: full, error: e.message })
    }
  }
  return found
}

const isEnabled = (cap, settings) =>
  settings.capabilities.enabled[cap.name] ?? cap.enabledByDefault ?? true

/**
 * Capabilities that apply to this report: enabled, connectors configured,
 * and shouldActivate (if present) returns true. A throwing shouldActivate
 * deactivates only its own capability.
 */
function activeFor(report, context, settings, configuredNames) {
  return loadAll().filter(cap => {
    if (cap.error || !isEnabled(cap, settings)) return false
    if (!cap.requiredConnectors.every(n => configuredNames.includes(n))) return false
    try {
      return cap.shouldActivate ? Boolean(cap.shouldActivate(report, context)) : true
    } catch { return false }
  })
}

/** Prompt block appended to the system prompt for each active capability. */
const instructionBlock = caps =>
  caps.map(c => `## Capacidad activa: ${c.displayName}\n${c.instructions.trim()}`).join('\n\n')

/** Settings-UI listing: everything found, with enabled state and load errors. */
function describeAll(settings) {
  return loadAll().map(cap => ({
    name: cap.name,
    displayName: cap.displayName || cap.name,
    description: cap.description || '',
    requiredConnectors: cap.requiredConnectors,
    enabled: !cap.error && isEnabled(cap, settings),
    error: cap.error
  }))
}

module.exports = { userDir, loadAll, activeFor, instructionBlock, describeAll }
