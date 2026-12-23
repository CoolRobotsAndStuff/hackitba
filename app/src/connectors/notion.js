/**
 * @file Notion connector — tasks and calendar in one.
 *
 * Operates on ONE user-chosen database. Pages with a date property surface in
 * Notion Calendar automatically, so writing dated tasks here IS the calendar
 * integration — Notion Calendar has no separate public API.
 *
 * Property names (title/date/status/relations) vary per database, so the
 * schema is introspected once and cached per database id. A relation property
 * whose name matches /depend|bloq|block/ is treated as the dependency edge
 * the scheduler consumes.
 */
const API = 'https://api.notion.com/v1'
const NOTION_VERSION = '2022-06-28'

const cfg = settings => settings.connectors.notion || {}

const schemaCache = new Map()

async function api(token, method, path, body) {
  const resp = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await resp.json()
  if (!resp.ok) throw new Error(`Notion ${resp.status}: ${data.message || JSON.stringify(data).slice(0, 150)}`)
  return data
}

/**
 * Map the database's real property names to the roles HALeph needs.
 * @returns {{title: string, date: ?string, status: ?string, statusType: ?string, deps: ?string}}
 * @throws when the database has no title property (not a usable database).
 */
async function getSchema(token, dbId) {
  if (schemaCache.has(dbId)) return schemaCache.get(dbId)
  const db = await api(token, 'GET', `/databases/${dbId}`)
  const schema = { title: null, date: null, status: null, statusType: null, deps: null }
  for (const [name, prop] of Object.entries(db.properties)) {
    if (prop.type === 'title') schema.title = name
    else if (prop.type === 'date' && !schema.date) schema.date = name
    else if ((prop.type === 'status' || prop.type === 'select') && !schema.status) {
      schema.status = name; schema.statusType = prop.type
    } else if (prop.type === 'relation' && /depend|bloq|block/i.test(name)) schema.deps = name
  }
  if (!schema.title) throw new Error('La base de Notion no tiene propiedad de título')
  schemaCache.set(dbId, schema)
  return schema
}

function pageToTask(page, schema) {
  const p = page.properties
  const date = schema.date ? p[schema.date]?.date : null
  const statusProp = schema.status ? p[schema.status] : null
  return {
    id: page.id,
    title: (p[schema.title]?.title || []).map(t => t.plain_text).join(''),
    start: date?.start || null,
    end: date?.end || null,
    status: statusProp?.status?.name || statusProp?.select?.name || null,
    deps: schema.deps ? (p[schema.deps]?.relation || []).map(r => r.id) : [],
    url: page.url
  }
}

/** Notion properties payload from HALeph's flat params; unknown roles are skipped. */
function buildProperties(schema, { title, start, end, status }) {
  const props = {}
  if (title !== undefined) props[schema.title] = { title: [{ text: { content: title } }] }
  if (start !== undefined && schema.date) props[schema.date] = { date: { start, end: end || null } }
  if (status !== undefined && schema.status) {
    props[schema.status] = { [schema.statusType]: { name: status } }
  }
  return props
}

async function listTasks(settings) {
  const { token, tasksDbId } = cfg(settings)
  const schema = await getSchema(token, tasksDbId)
  const data = await api(token, 'POST', `/databases/${tasksDbId}/query`, { page_size: 100 })
  return data.results.map(page => pageToTask(page, schema))
}

// ── Connector contract ───────────────────────────────────────────────────────

const name = 'notion'
const displayName = 'Notion'

const authFields = [
  { key: 'token', label: 'Token de integración interna (notion.so/my-integrations)', secret: true },
  { key: 'tasksDbId', label: 'ID de la base de tareas (32 caracteres del URL)' }
]

const tools = [
  {
    name: 'notion_create_task',
    description: 'Crea una tarea en la base de Notion. Si lleva fecha (start, opcionalmente end), aparece en Notion Calendar.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        start: { type: 'string', description: 'YYYY-MM-DD' },
        end: { type: 'string', description: 'YYYY-MM-DD, opcional' },
        status: { type: 'string', description: 'Nombre exacto de un estado de la base' }
      },
      required: ['title']
    }
  },
  {
    name: 'notion_update_task',
    description: 'Actualiza título, fechas o estado de una tarea existente (page_id de la lista de tareas del contexto).',
    parameters: {
      type: 'object',
      properties: {
        page_id: { type: 'string' },
        title: { type: 'string' },
        start: { type: 'string', description: 'YYYY-MM-DD' },
        end: { type: 'string' },
        status: { type: 'string' }
      },
      required: ['page_id']
    }
  }
]

async function execute(toolName, params, settings) {
  const { token, tasksDbId } = cfg(settings)
  const schema = await getSchema(token, tasksDbId)

  if (toolName === 'notion_create_task') {
    const page = await api(token, 'POST', '/pages', {
      parent: { database_id: tasksDbId },
      properties: buildProperties(schema, params)
    })
    return { success: true, message: `Tarea creada en Notion: ${params.title}`, data: { page_id: page.id } }
  }
  if (toolName === 'notion_update_task') {
    await api(token, 'PATCH', `/pages/${params.page_id}`, {
      properties: buildProperties(schema, params)
    })
    return { success: true, message: 'Tarea actualizada en Notion' }
  }
  throw new Error(`Tool desconocida: ${toolName}`)
}

const isConfigured = settings => Boolean(cfg(settings).token && cfg(settings).tasksDbId)

/** Context fragment: `tareas` is the conventional key the planner's scheduler reads. */
const gatherContext = async settings => ({ tareas: await listTasks(settings) })

module.exports = { name, displayName, authFields, tools, execute, isConfigured, gatherContext, listTasks }
