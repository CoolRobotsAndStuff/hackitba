/**
 * @file Capability generation — two paths to a new capability file:
 *  1. generate(): the user describes the behavior, the LLM writes the file.
 *  2. suggestFromHistory(): HALeph notices a repeated pattern in executed
 *     plans and proposes generating a capability for it (the feed shows the
 *     suggestion; accepting it routes through generate()).
 *
 * Generated files are saved with `enabledByDefault: false` enforced, so
 * nothing the model wrote runs before the user has seen it listed in
 * Configuración and enabled it deliberately.
 */
const fs = require('fs')
const path = require('path')
const registry = require('./registry')
const connectors = require('../connectors/registry')

/** How many executed plans must reuse a tool before we suggest automating it. */
const SUGGESTION_THRESHOLD = 3

const CONTRACT_DOC = `module.exports = {
  name: 'id_unico_snake_case',
  displayName: 'Nombre legible',
  description: 'Una línea: qué automatiza',
  requiredConnectors: ['notion'],        // conectores que usa
  enabledByDefault: false,
  shouldActivate(report, context) {      // opcional; sincrónica y barata
    return /palabra_clave/i.test(report)
  },
  instructions: \`Bloque en español para el system prompt del LLM:
qué hacer y con qué tools exactas (connector + tool), paso a paso.\`
}`

/**
 * Ask the configured LLM to write a capability file from a plain-language
 * description, validate it actually loads and satisfies the contract, and
 * save it into the user capabilities folder.
 *
 * @param {string} description  What the user wants automated, in their words.
 * @param {object} settings     Full app settings (LLM section + connectors).
 * @returns {Promise<{name: string, file: string}>}
 * @throws when the model's output is not loadable — nothing is saved.
 */
async function generate(description, settings) {
  const llm = require('../ai')
  const code = await llm.generateCode(
    `Escribí un archivo de capacidad de HALeph (JavaScript CommonJS) que implemente:
"${description}"

Contrato exacto del archivo:
${CONTRACT_DOC}

Tools disponibles (usá SOLO estas en instructions):
${connectors.toolDocs(settings) || '(ninguna)'}

Respondé ÚNICAMENTE el código JavaScript, sin explicaciones ni markdown.`,
    settings.llm
  )

  const cleaned = code.replace(/^```(javascript|js)?\s*/m, '').replace(/```\s*$/m, '').trim()

  // Validate in a temp file BEFORE it can ever be loaded as a capability.
  const tmp = path.join(registry.userDir(), `.tmp-${Date.now()}.js`)
  fs.writeFileSync(tmp, cleaned)
  let mod
  try {
    mod = require(tmp)
    delete require.cache[require.resolve(tmp)]
    if (typeof mod.name !== 'string' || typeof mod.instructions !== 'string' || !Array.isArray(mod.requiredConnectors)) {
      throw new Error('el código generado no cumple el contrato de capacidad')
    }
  } catch (e) {
    fs.unlinkSync(tmp)
    throw new Error(`Generación fallida: ${e.message}`)
  }

  // Review-before-run: force the disabled default regardless of what the model wrote.
  const guarded = cleaned.includes('enabledByDefault')
    ? cleaned.replace(/enabledByDefault\s*:\s*true/g, 'enabledByDefault: false')
    : cleaned.replace('module.exports = {', 'module.exports = {\n  enabledByDefault: false,')

  const file = path.join(registry.userDir(), `${mod.name.replace(/[^a-z0-9_]/gi, '_')}.js`)
  fs.writeFileSync(file, guarded)
  fs.unlinkSync(tmp)
  return { name: mod.name, file }
}

/**
 * Pattern detection over execution history: a tool used in >= threshold
 * distinct executed plans, not yet covered by any capability and not
 * previously dismissed, becomes a suggestion.
 *
 * Deliberately simple — frequency, not semantics. The LLM adds the semantics
 * when the user accepts and generate() runs with this description.
 *
 * @returns {?{id: string, description: string, tool: string, count: number}}
 */
function suggestFromHistory(history, settings) {
  const toolCounts = {}
  for (const entry of history) {
    const toolsInPlan = new Set((entry.actions || []).map(a => `${a.connector}/${a.tool}`))
    toolsInPlan.forEach(t => { toolCounts[t] = (toolCounts[t] || 0) + 1 })
  }

  const covered = new Set()
  registry.loadAll().forEach(cap => {
    if (!cap.error) cap.requiredConnectors.forEach(c => covered.add(c))
  })
  const dismissed = new Set(settings.capabilities.dismissedSuggestions)

  for (const [key, count] of Object.entries(toolCounts).sort((a, b) => b[1] - a[1])) {
    const [connector, tool] = key.split('/')
    const id = `auto_${tool}`
    if (count < SUGGESTION_THRESHOLD || covered.has(connector) || dismissed.has(id)) continue
    return {
      id,
      tool,
      count,
      description: `Detecté que ${count} planes ejecutados usaron "${tool}" (${connector}). ` +
        `Generar una capacidad que aplique ${tool} automáticamente cuando el reporte lo amerite, ` +
        `siguiendo los patrones de mis planes anteriores.`
    }
  }
  return null
}

module.exports = { generate, suggestFromHistory }
