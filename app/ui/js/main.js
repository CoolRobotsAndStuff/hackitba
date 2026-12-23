/**
 * @file UI entry — the three pages (Actividad / Historial / Configuración),
 * the report→plan→execute flow, and the coach cards. Feed-first by design:
 * the AI never talks in prose — it asks permission through plan cards and
 * reports results back, nothing resembles a conversation.
 */
import { setActive } from './logo.js'
import { card, addLines, addButtons } from './cards.js'
import settings from './settings.js'

// ═══ Pages ══════════════════════════════════════════════════════════════════
const tabBtns = document.querySelectorAll('.tab-btn')
const tabPanels = document.querySelectorAll('.tab-panel')

function switchTab(t) {
  tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === t))
  tabPanels.forEach(p => p.classList.toggle('active', p.dataset.tab === t))
  document.getElementById('report-area').style.display = t === 'feed' ? '' : 'none'
  if (t === 'history') loadHistory()
  if (t === 'config') settings.render()
}
tabBtns.forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)))
document.getElementById('btn-settings').addEventListener('click', () => switchTab('config'))

// ═══ Boot cards: system status, coach alerts, pattern suggestion ════════════
async function showStatusCard() {
  const s = await window.haleph.connectorStatus()
  const el = card('sys', 'Estado del sistema')
  const llmLabel = s.llmProvider === 'ollama'
    ? (s.llm ? 'Ollama conectado' : 'Ollama no responde — corré "ollama serve"')
    : 'Proveedor: Claude API'
  const lines = [
    { text: `◈ ${llmLabel}`, cls: s.llm || s.llmProvider !== 'ollama' ? 'ok' : 'err' }
  ]
  for (const [key, value] of Object.entries(s)) {
    if (['llm', 'llmProvider', 'customApis'].includes(key)) continue
    lines.push({ text: `◈ ${key} ${value ? 'configurado' : 'sin configurar'}`, cls: value ? 'ok' : 'dim' })
  }
  if (s.customApis.length) lines.push({ text: `◈ APIs: ${s.customApis.join(', ')}`, cls: 'ok' })
  addLines(el, lines)
  const anyConfigured = Object.entries(s).some(([k, v]) => v === true && k !== 'llm')
  if (!anyConfigured) {
    addButtons(el, [{ label: 'Abrir configuración', onClick: () => switchTab('config') }])
  }
}

/**
 * Coach alerts as feed cards. Threshold alerts are informational (warn);
 * proposals carry Aceptar/Rechazar — accepting applies the change (new
 * target, generated capability), rejecting dismisses it for the day.
 */
async function showCoachCards() {
  const alerts = await window.haleph.coachCheck()
  for (const alert of alerts) {
    if (alert.kind === 'threshold') {
      addLines(card('coach', 'Objetivo de foco'), [{ text: alert.message, cls: 'warn' }])
      continue
    }
    const el = card('coach', 'Propuesta del coach')
    addLines(el, [alert.message], 'dim')
    const btns = addButtons(el, [
      {
        label: 'Aceptar',
        primary: true,
        onClick: async () => {
          btns.remove()
          const r = await window.haleph.coachAccept(alert.proposal)
          addLines(el, [r.error
            ? { text: `✗ ${r.error}`, cls: 'err' }
            : { text: `✓ ${r.message}`, cls: 'ok' }])
        }
      },
      {
        label: 'Rechazar',
        onClick: () => { window.haleph.coachDismiss(alert.id); el.remove() }
      }
    ])
  }
}

/** Repeated-tool pattern noticed in history → offer to automate it. */
async function showSuggestionCard() {
  const suggestion = await window.haleph.getSuggestion()
  if (!suggestion) return
  const el = card('suggest', 'Patrón detectado')
  addLines(el, [suggestion.description], 'dim')
  addButtons(el, [
    {
      label: 'Generar capacidad',
      primary: true,
      onClick: async () => {
        addLines(el, ['Generando…'], 'dim')
        const r = await window.haleph.generateCapability(suggestion.description)
        addLines(el, [r.error
          ? { text: `✗ ${r.error}`, cls: 'err' }
          : { text: `✓ Capacidad "${r.name}" creada — activala en Configuración`, cls: 'ok' }])
      }
    },
    {
      label: 'Descartar',
      onClick: () => { window.haleph.dismissSuggestion(suggestion.id); el.remove() }
    }
  ])
}

// ═══ Report → plan → execute ════════════════════════════════════════════════
const input = document.getElementById('report-input')
const reportBtn = document.getElementById('report-btn')

async function submitReport() {
  const text = input.value.trim()
  if (!text) return
  input.value = ''
  reportBtn.disabled = true
  setActive(true)

  card('report', text)
  const working = card('sys')
  addLines(working, ['Analizando el estado del proyecto…'], 'dim')

  const plan = await window.haleph.generatePlan(text)
  working.remove()
  setActive(false)
  reportBtn.disabled = false

  if (plan.error) {
    addLines(card('sys'), [{ text: plan.error, cls: 'err' }])
    return
  }
  renderPlanCard(text, plan)
}

function renderPlanCard(report, plan) {
  const el = card('plan', plan.summary)
  if (plan.activeCapabilities?.length) {
    addLines(el, [{ text: `Capacidades aplicadas: ${plan.activeCapabilities.join(', ')}`, cls: 'dim' }])
  }
  if (plan.actions.length) addLines(el, plan.actions.map(a => `▸ ${a.label}`))
  if (plan.warnings.length) addLines(el, plan.warnings.map(w => ({ text: `⚠ ${w}`, cls: 'warn' })))
  if (!plan.actions.length) return

  const btns = addButtons(el, [
    {
      label: `Ejecutar ${plan.actions.length} ${plan.actions.length === 1 ? 'cambio' : 'cambios'}`,
      primary: true,
      onClick: async () => {
        btns.remove()
        setActive(true)
        const { results } = await window.haleph.executePlan({ report, summary: plan.summary, actions: plan.actions })
        setActive(false)
        addLines(card('exec'), results.map(r => ({
          text: `${r.success ? '✓' : '✗'} ${r.label || ''} — ${r.message}`,
          cls: r.success ? 'ok' : 'err'
        })))
      }
    },
    { label: 'Descartar', onClick: () => btns.remove() }
  ])
}

reportBtn.addEventListener('click', submitReport)
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitReport() }
})

// ═══ Historial page: productivity log + executed plans ══════════════════════
const historyList = document.getElementById('history-list')

async function renderProductivitySummary() {
  const host = document.getElementById('productivity-summary')
  const { records, coach } = await window.haleph.getProductivity()
  host.innerHTML = ''
  const box = document.createElement('div')
  box.className = 'prod-box'
  const title = document.createElement('div')
  title.className = 'cfg-label-sm'
  title.textContent = `Productividad — objetivo actual: ${coach.targetFocusMinutes} min/día`
  box.appendChild(title)
  if (!records.length) {
    const empty = document.createElement('div')
    empty.className = 'cap-desc'
    empty.textContent = 'Sin registros todavía (se cargan con Rize configurado)'
    box.appendChild(empty)
  } else {
    records.slice(0, 7).forEach(r => {
      const row = document.createElement('div')
      row.className = 'prod-row'
      row.textContent = `${r.date} — ${Math.round(r.focusMinutes)}/${r.target} min ${r.met ? '✓' : '✗'}`
      row.classList.add(r.met ? 'ok' : 'err')
      box.appendChild(row)
    })
  }
  host.appendChild(box)
}

async function loadHistory() {
  await renderProductivitySummary()
  const history = await window.haleph.getHistory()
  historyList.innerHTML = ''
  if (!history.length) {
    historyList.innerHTML = '<div class="empty-state">Sin planes ejecutados todavía</div>'
    return
  }
  history.forEach(entry => {
    const el = document.createElement('div')
    el.className = 'history-entry'
    const time = document.createElement('div')
    time.className = 'h-time'
    time.textContent = new Date(entry.timestamp)
      .toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    const summary = document.createElement('div')
    summary.className = 'h-summary'
    summary.textContent = entry.summary || entry.report || ''
    const ok = (entry.results || []).filter(r => r.success).length
    const stats = document.createElement('div')
    stats.className = 'h-stats'
    stats.textContent = `${ok}/${(entry.results || []).length} acciones exitosas`
    el.append(time, summary, stats)
    historyList.appendChild(el)
  })
}
document.getElementById('btn-clear-history').addEventListener('click', async () => {
  await window.haleph.clearHistory(); loadHistory()
})

// ═══ Boot ═══════════════════════════════════════════════════════════════════
window.haleph.onOverlayOpened(() => {
  setTimeout(() => document.getElementById('sidebar').classList.add('visible'), 10)
  input.focus()
})
document.getElementById('btn-close').addEventListener('click', () => window.haleph.hideOverlay())
settings.init()
showStatusCard().then(showCoachCards).then(showSuggestionCard)
