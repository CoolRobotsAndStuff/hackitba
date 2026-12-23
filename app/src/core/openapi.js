/**
 * OpenAPI auto-discovery — turns any API with a JSON OpenAPI/Swagger spec
 * into planner tools without writing a connector by hand.
 *
 * Flow: the user adds a base URL in Settings → discover() finds and caches
 * the spec → specToTools() exposes each operation as a tool the LLM can put
 * in a plan → execute() performs the real HTTP call.
 *
 * YAML specs are not supported (keeps the app dependency-free); the standard
 * JSON endpoints cover the overwhelming majority of published specs.
 */
const path = require('path')
const fs = require('fs')

const SPEC_PATHS = ['', '/openapi.json', '/swagger.json', '/api-docs', '/docs/openapi.json']
const MAX_TOOLS_PER_API = 40

function cacheDir() {
  const { app } = require('electron')
  const dir = path.join(app.getPath('userData'), 'openapi_cache')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const cacheFile = name => path.join(cacheDir(), `${name}.json`)

/** Find, download, and cache a spec. Returns { spec, specUrl }. */
async function discover(name, baseUrl, specUrl) {
  const candidates = specUrl ? [specUrl] : SPEC_PATHS.map(p => baseUrl.replace(/\/$/, '') + p)
  for (const url of candidates) {
    try {
      const resp = await fetch(url, { headers: { Accept: 'application/json' } })
      if (!resp.ok) continue
      const spec = await resp.json()
      if (!spec.paths) continue
      fs.writeFileSync(cacheFile(name), JSON.stringify(spec))
      return { spec, specUrl: url }
    } catch { /* try next candidate */ }
  }
  throw new Error(`No se encontró un spec OpenAPI (JSON) para ${baseUrl}`)
}

function loadCachedSpec(name) {
  try { return JSON.parse(fs.readFileSync(cacheFile(name), 'utf8')) } catch { return null }
}

const sanitize = s => s.replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 60)

/** Convert spec operations into the shared tool format. */
function specToTools(spec, apiName) {
  const tools = []
  for (const [route, pathItem] of Object.entries(spec.paths || {})) {
    for (const [method, op] of Object.entries(pathItem)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue
      if (tools.length >= MAX_TOOLS_PER_API) return tools

      const params = { type: 'object', properties: {}, required: [] }
      for (const p of op.parameters || []) {
        params.properties[p.name] = {
          type: p.schema?.type || 'string',
          description: p.description || `(${p.in})`
        }
        if (p.required) params.required.push(p.name)
      }
      const bodySchema = op.requestBody?.content?.['application/json']?.schema
      if (bodySchema?.properties) {
        for (const [name, prop] of Object.entries(bodySchema.properties)) {
          params.properties[name] = { type: prop.type || 'string', description: prop.description || '(body)' }
        }
        for (const r of bodySchema.required || []) params.required.push(r)
      }

      tools.push({
        name: sanitize(`${apiName}_${op.operationId || method + '_' + route}`),
        description: op.summary || op.description || `${method.toUpperCase()} ${route}`,
        parameters: params,
        _http: { method, route }        // execution metadata, stripped from LLM view
      })
    }
  }
  return tools
}

/** Execute one discovered operation against the live API. */
async function execute(apiConfig, tool, params) {
  const { method, route } = tool._http
  let url = apiConfig.baseUrl.replace(/\/$/, '') + route
  const rest = { ...params }

  // Path params: /issues/{id} — consume matching keys from params.
  url = url.replace(/\{([^}]+)\}/g, (_, key) => {
    const v = rest[key]; delete rest[key]
    return encodeURIComponent(v ?? '')
  })

  const headers = { 'Content-Type': 'application/json' }
  if (apiConfig.authHeader) headers.Authorization = apiConfig.authHeader

  const opts = { method: method.toUpperCase(), headers }
  if (['get', 'delete'].includes(method)) {
    const qs = new URLSearchParams(Object.entries(rest).filter(([, v]) => v != null))
    if ([...qs].length) url += `?${qs}`
  } else {
    opts.body = JSON.stringify(rest)
  }

  const resp = await fetch(url, opts)
  const text = await resp.text()
  if (!resp.ok) throw new Error(`${apiConfig.name} HTTP ${resp.status}: ${text.slice(0, 150)}`)
  return { success: true, message: `${apiConfig.name}: ${method.toUpperCase()} ${route} OK`, data: text.slice(0, 500) }
}

module.exports = { discover, loadCachedSpec, specToTools, execute }
