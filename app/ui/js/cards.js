/**
 * @file Feed card primitives. Every feed entry is a tagged card — there are
 * no chat bubbles anywhere in this app.
 */
const feed = document.getElementById('feed')

const TAGS = { report: 'Reporte', plan: 'Plan', exec: 'Ejecución', sys: 'Sistema', suggest: 'Sugerencia', coach: 'Coach' }

/** Append a card of the given kind; returns the element for further content. */
export function card(kind, title) {
  const el = document.createElement('div')
  el.className = `card card-${kind}`
  const tag = document.createElement('div')
  tag.className = 'card-tag'
  tag.textContent = TAGS[kind] || kind
  el.appendChild(tag)
  if (title) {
    const t = document.createElement('div')
    t.className = 'card-title'
    t.textContent = title
    el.appendChild(t)
  }
  feed.appendChild(el)
  feed.scrollTop = feed.scrollHeight
  return el
}

/**
 * Append a block of lines to a card. Lines are strings or {text, cls} where
 * cls ∈ ok|warn|err|dim colors the line.
 */
export function addLines(el, lines, cls = '') {
  const box = document.createElement('div')
  box.className = 'card-lines'
  lines.forEach(l => {
    const ln = document.createElement('div')
    ln.className = `card-line ${l.cls || cls}`
    ln.textContent = l.text ?? l
    box.appendChild(ln)
  })
  el.appendChild(box)
  return box
}

/** Append a button row; buttons = [{label, primary?, onClick}]. Returns the row. */
export function addButtons(el, buttons) {
  const row = document.createElement('div')
  row.className = 'card-buttons'
  buttons.forEach(({ label, primary, onClick }) => {
    const b = document.createElement('button')
    b.className = primary ? 'primary-btn' : 'ghost-btn'
    b.textContent = label
    b.addEventListener('click', onClick)
    row.appendChild(b)
  })
  el.appendChild(row)
  return row
}
