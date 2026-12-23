/**
 * @file Configuración page. The connector credential sections are built at
 * runtime from each connector's declared authFields — a connector added as a
 * single file gets its inputs here with zero UI changes. Also hosts the
 * capabilities manager (toggle / generate / open folder) and custom-API
 * discovery.
 */
const $ = id => document.getElementById(id)

/** input id for a connector credential field — kept collision-free by prefix. */
const fieldId = (connector, key) => `cfg-conn-${connector}-${key}`

async function renderConnectorSections(settings) {
  const host = $('cfg-connectors')
  host.innerHTML = ''
  const fields = await window.haleph.connectorFields()

  for (const { name, displayName, authFields } of fields) {
    if (!authFields.length) continue
    const section = document.createElement('div')
    section.className = 'cfg-section'
    const heading = document.createElement('div')
    heading.className = 'cfg-label-sm'
    heading.textContent = displayName
    section.appendChild(heading)

    for (const f of authFields) {
      const label = document.createElement('label')
      label.className = 'cfg-field-label'
      label.textContent = f.label
      const input = document.createElement('input')
      input.className = 'cfg-input'
      input.id = fieldId(name, f.key)
      input.type = f.secret ? 'password' : 'text'
      input.value = settings.connectors[name]?.[f.key] || ''
      section.append(label, input)
    }
    host.appendChild(section)
  }
}

async function collectConnectorValues() {
  const fields = await window.haleph.connectorFields()
  const connectors = {}
  for (const { name, authFields } of fields) {
    connectors[name] = {}
    for (const f of authFields) {
      connectors[name][f.key] = $(fieldId(name, f.key)).value.trim()
    }
  }
  return connectors
}

async function renderCapabilities() {
  const host = $('cfg-capabilities-list')
  host.innerHTML = ''
  const caps = await window.haleph.listCapabilities()
  if (!caps.length) {
    host.innerHTML = '<div class="empty-state">Sin capacidades — generá una abajo o agregá un .js a la carpeta</div>'
    return
  }
  caps.forEach(cap => {
    const row = document.createElement('div')
    row.className = 'cap-row'

    const toggle = document.createElement('input')
    toggle.type = 'checkbox'
    toggle.checked = cap.enabled
    toggle.disabled = Boolean(cap.error)
    toggle.addEventListener('change', () => window.haleph.toggleCapability(cap.name, toggle.checked))

    const info = document.createElement('div')
    info.className = 'cap-info'
    const title = document.createElement('div')
    title.className = 'cap-name'
    title.textContent = cap.displayName
    const desc = document.createElement('div')
    desc.className = 'cap-desc'
    desc.textContent = cap.error ? `✗ ${cap.error}` : cap.description
    if (cap.error) desc.classList.add('err')
    info.append(title, desc)

    row.append(toggle, info)
    host.appendChild(row)
  })
}

function renderApiList(apis) {
  const list = $('cfg-apis-list')
  list.innerHTML = ''
  apis.forEach(a => {
    const row = document.createElement('div')
    row.className = 'api-row'
    row.textContent = `${a.name} — ${a.baseUrl}`
    list.appendChild(row)
  })
}

/** Fill every field from stored settings. Called on entering the Configuración tab. */
async function render() {
  const settings = await window.haleph.getSettings()
  $('cfg-llm-provider').value = settings.llm.provider
  $('cfg-llm-model').value = settings.llm.model
  $('cfg-llm-baseurl').value = settings.llm.baseUrl
  $('cfg-llm-anthropic').value = settings.llm.anthropicKey
  await renderConnectorSections(settings)
  await renderCapabilities()
  renderApiList(settings.customApis || [])
}

/** One-time button bindings. */
function init() {
  $('cfg-save-btn').addEventListener('click', async () => {
    await window.haleph.saveSettings({
      llm: {
        provider: $('cfg-llm-provider').value,
        model: $('cfg-llm-model').value.trim(),
        baseUrl: $('cfg-llm-baseurl').value.trim(),
        anthropicKey: $('cfg-llm-anthropic').value.trim()
      },
      connectors: await collectConnectorValues()
    })
    $('cfg-save-msg').textContent = 'Configuración guardada'
    setTimeout(() => { $('cfg-save-msg').textContent = '' }, 2500)
  })

  $('cfg-cap-generate').addEventListener('click', async () => {
    const msg = $('cfg-cap-msg')
    const description = $('cfg-cap-description').value.trim()
    if (!description) { msg.textContent = 'Describí el comportamiento primero'; return }
    msg.textContent = 'Generando (puede tardar con modelos locales)…'
    const r = await window.haleph.generateCapability(description)
    if (r.error) { msg.textContent = `✗ ${r.error}`; return }
    msg.textContent = `✓ Capacidad "${r.name}" creada — revisala y activala en la lista`
    $('cfg-cap-description').value = ''
    renderCapabilities()
  })

  $('cfg-cap-folder').addEventListener('click', () => window.haleph.openCapabilitiesFolder())

  $('cfg-api-discover').addEventListener('click', async () => {
    const msg = $('cfg-api-msg')
    const name = $('cfg-api-name').value.trim()
    const baseUrl = $('cfg-api-baseurl').value.trim()
    if (!name || !baseUrl) { msg.textContent = 'Falta nombre o URL base'; return }
    msg.textContent = 'Buscando spec…'
    try {
      const r = await window.haleph.discoverApi({
        name, baseUrl,
        specUrl: $('cfg-api-specurl').value.trim() || undefined,
        authHeader: $('cfg-api-auth').value.trim() || undefined
      })
      msg.textContent = `✓ ${r.name}: ${r.toolCount} operaciones descubiertas`
      const s = await window.haleph.getSettings()
      renderApiList(s.customApis || [])
    } catch (e) {
      msg.textContent = `✗ ${e.message}`
    }
  })
}

export default { init, render }
