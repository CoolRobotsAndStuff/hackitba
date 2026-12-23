/**
 * @file LLM provider layer. Two entry points — generatePlan() and
 * generateCode() — over one provider seam. The plan contract (the
 * propose_plan schema below) lives here and only here: providers transport
 * messages and parse responses, they never define shapes.
 * Switching providers is a settings change, nothing more.
 */
const ollama = require('./ollama')
const claude = require('./claude')

const provider = settings => (settings.provider === 'claude' ? claude : ollama)

/**
 * The single tool every provider forces the model to call.
 * `label` is written by the model in Spanish — the UI renders it verbatim,
 * so no per-action label map exists anywhere in the frontend.
 */
const PLAN_SCHEMA = {
  name: 'propose_plan',
  description: 'Propone un plan de acciones concretas para responder al reporte del usuario',
  parameters: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Resumen en español del plan y su razonamiento' },
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            connector: { type: 'string', description: 'Nombre del conector, ej: notion' },
            tool: { type: 'string', description: 'Nombre exacto de la tool del conector' },
            params: { type: 'object', description: 'Argumentos para la tool' },
            label: { type: 'string', description: 'Descripción breve en español de la acción, para mostrar al usuario' }
          },
          required: ['connector', 'tool', 'params', 'label']
        }
      },
      warnings: { type: 'array', items: { type: 'string' } }
    },
    required: ['summary', 'actions']
  }
}

function buildSystemPrompt(toolDocs, capabilityInstructions) {
  let prompt = `Sos HALeph, un orquestador de proyectos. El usuario declara un hecho \
("X se atrasó", "hay que planificar Y") y vos respondés ÚNICAMENTE con una llamada \
a la tool propose_plan. Nunca respondas con texto libre.

Razonás sobre dependencias entre tareas, deadlines y datos de productividad. \
Si una tarea bloqueante se mueve, movés también TODAS sus dependientes. \
Las fechas van en formato YYYY-MM-DD. El summary y cada label van en español.

Solo podés usar estas tools de conectores en las actions (campo connector + tool):

${toolDocs || '(No hay conectores configurados: devolvé un plan con actions vacío y un warning explicando qué falta configurar.)'}`

  if (capabilityInstructions) {
    prompt += `\n\nInstrucciones adicionales del usuario (capacidades activas — cumplilas al armar el plan):\n\n${capabilityInstructions}`
  }
  return prompt
}

/**
 * Report → validated-shape plan.
 * @param {string} userInput  The user's declarative report.
 * @param {object} context    Whatever the planner gathered (tasks, timeline, productivity).
 * @param {string} toolDocs   Plain-text docs of every available connector tool.
 * @param {string} capabilityInstructions  Prompt block of active capabilities ('' when none).
 * @param {object} settings   The llm section of app settings.
 * @returns {Promise<{summary: string, actions: Array, warnings: Array}>}
 */
async function generatePlan(userInput, context, toolDocs, capabilityInstructions, settings) {
  const messages = [
    { role: 'system', content: buildSystemPrompt(toolDocs, capabilityInstructions) },
    { role: 'user', content: JSON.stringify({ reporte: userInput, contexto: context }) }
  ]
  const plan = await provider(settings).generatePlan(messages, PLAN_SCHEMA, settings)
  return {
    summary: plan.summary || '',
    actions: Array.isArray(plan.actions) ? plan.actions : [],
    warnings: Array.isArray(plan.warnings) ? plan.warnings : []
  }
}

/**
 * Free-text generation for the capability generator (no tool forcing).
 * @returns {Promise<string>} The model's raw text response.
 */
function generateCode(prompt, settings) {
  return provider(settings).generateText([{ role: 'user', content: prompt }], settings)
}

module.exports = { generatePlan, generateCode }
