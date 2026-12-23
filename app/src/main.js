/**
 * @file Entry point — wires the OS shell (window.js) to the IPC surface
 * (ipc.js) and runs the hourly coach check. All intelligence lives in the
 * sibling modules; there is no server: the whole app is this Electron
 * process plus a local Ollama.
 */
const { app, globalShortcut, Notification } = require('electron')
const shell = require('./window')
const ipc = require('./ipc')
const coach = require('./core/coach')
const store = require('./store')

const COACH_INTERVAL_MS = 60 * 60 * 1000
const COACH_FIRST_RUN_MS = 30 * 1000   // give connectors a moment after boot

/** Hourly negative-reinforcement pass: threshold alerts become OS notifications. */
async function notifyCoachAlerts() {
  try {
    const alerts = await coach.check(store.getSettings())
    for (const a of alerts.filter(a => a.notify)) {
      new Notification({ title: 'HALeph', body: a.message }).show()
    }
  } catch { /* connectors offline — next cycle retries */ }
}

app.whenReady().then(() => {
  shell.create()
  ipc.register({ hideOverlay: shell.hide })
  setTimeout(notifyCoachAlerts, COACH_FIRST_RUN_MS)
  setInterval(notifyCoachAlerts, COACH_INTERVAL_MS)
})

app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', e => e.preventDefault())   // lives in the tray
