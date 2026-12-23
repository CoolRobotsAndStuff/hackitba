/**
 * @file Ollama provider (default) — Ollama's OpenAI-compatible endpoint.
 * Requires a local `ollama serve` with the configured model pulled.
 */

async function chat(settings, body) {
  const url = `${settings.baseUrl.replace(/\/$/, '')}/chat/completions`
  let resp
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: settings.model, temperature: 0, ...body })
    })
  } catch {
    throw new Error(`No se pudo conectar a Ollama en ${settings.baseUrl} — ¿está corriendo "ollama serve"?`)
  }
  if (!resp.ok) {
    throw new Error(`Ollama HTTP ${resp.status}: ${(await resp.text()).slice(0, 200)}`)
  }
  return resp.json()
}

/**
 * @returns the propose_plan arguments. Falls back to parsing JSON out of the
 * content because some local models answer inline instead of tool-calling.
 */
async function generatePlan(messages, planSchema, settings) {
  const data = await chat(settings, {
    messages,
    tools: [{ type: 'function', function: planSchema }],
    tool_choice: { type: 'function', function: { name: planSchema.name } }
  })
  const msg = data.choices?.[0]?.message || {}
  const call = (msg.tool_calls || []).find(c => c.function?.name === planSchema.name)
  if (call) return JSON.parse(call.function.arguments)

  const text = (msg.content || '').replace(/```(json)?/g, '').trim()
  if (text.startsWith('{')) return JSON.parse(text)
  throw new Error('El modelo no devolvió un plan estructurado')
}

/** Plain text completion (capability generation). */
async function generateText(messages, settings) {
  const data = await chat(settings, { messages })
  return data.choices?.[0]?.message?.content || ''
}

module.exports = { generatePlan, generateText }
