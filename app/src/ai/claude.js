/**
 * @file Claude provider — optional alternative to Ollama.
 * Select it in Settings (provider: claude) with an Anthropic API key.
 */
const CLAUDE_MODEL = 'claude-sonnet-4-6'

async function request(settings, body) {
  if (!settings.anthropicKey) throw new Error('Falta la API key de Anthropic en Configuración')
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': settings.anthropicKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: settings.model?.startsWith('claude') ? settings.model : CLAUDE_MODEL,
      max_tokens: 2048,
      temperature: 0,
      ...body
    })
  })
  if (!resp.ok) {
    throw new Error(`Claude HTTP ${resp.status}: ${(await resp.text()).slice(0, 200)}`)
  }
  return resp.json()
}

/** Anthropic separates system from messages; split before sending. */
const split = messages => ({
  system: messages.find(m => m.role === 'system')?.content || '',
  messages: messages.filter(m => m.role !== 'system')
})

async function generatePlan(messages, planSchema, settings) {
  const data = await request(settings, {
    ...split(messages),
    tools: [{ name: planSchema.name, description: planSchema.description, input_schema: planSchema.parameters }],
    tool_choice: { type: 'tool', name: planSchema.name }
  })
  const block = (data.content || []).find(b => b.name === planSchema.name)
  if (!block) throw new Error('Claude no devolvió un plan estructurado')
  return block.input
}

/** Plain text completion (capability generation). */
async function generateText(messages, settings) {
  const data = await request(settings, split(messages))
  return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
}

module.exports = { generatePlan, generateText }
