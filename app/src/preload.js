/**
 * @file Context bridge — the renderer's entire capability surface.
 * Keep in 1:1 lockstep with src/ipc.js.
 */
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('haleph', {
  hideOverlay: () => ipcRenderer.send('hide-overlay'),
  onOverlayOpened: (cb) => ipcRenderer.on('overlay-opened', cb),

  generatePlan: (input) => ipcRenderer.invoke('plan:generate', input),
  executePlan: (payload) => ipcRenderer.invoke('plan:execute', payload),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  getHistory: () => ipcRenderer.invoke('history:get'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  connectorFields: () => ipcRenderer.invoke('connectors:fields'),
  connectorStatus: () => ipcRenderer.invoke('connectors:status'),
  discoverApi: (cfg) => ipcRenderer.invoke('openapi:discover', cfg),

  listCapabilities: () => ipcRenderer.invoke('capabilities:list'),
  toggleCapability: (name, enabled) => ipcRenderer.invoke('capabilities:toggle', { name, enabled }),
  generateCapability: (description) => ipcRenderer.invoke('capabilities:generate', description),
  openCapabilitiesFolder: () => ipcRenderer.invoke('capabilities:openFolder'),
  getSuggestion: () => ipcRenderer.invoke('capabilities:suggestion'),
  dismissSuggestion: (id) => ipcRenderer.invoke('capabilities:dismissSuggestion', id),

  coachCheck: () => ipcRenderer.invoke('coach:check'),
  coachAccept: (proposal) => ipcRenderer.invoke('coach:accept', proposal),
  coachDismiss: (id) => ipcRenderer.invoke('coach:dismiss', id),
  getProductivity: () => ipcRenderer.invoke('productivity:get')
})
