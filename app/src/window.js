/**
 * @file OS shell — overlay window, tray icon, global shortcut, and the Linux
 * .desktop integration. Hides every windowing concern from the rest of the
 * app; exports only create() and toggle().
 */
const { app, BrowserWindow, Tray, Menu, globalShortcut, screen, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')

let tray = null
let overlayWindow = null
let isVisible = false

function getIconPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'icon.png')
  return path.join(__dirname, '..', 'assets', 'icon.png')
}

/**
 * On Linux (Wayland) the dock icon only resolves through a .desktop file,
 * so we install one pointing at the current executable on every launch.
 */
function installDesktopFile() {
  if (process.platform !== 'linux') return
  const homeDir = require('os').homedir()
  const iconDst = path.join(homeDir, '.local', 'share', 'icons', 'haleph.png')
  try {
    fs.mkdirSync(path.dirname(iconDst), { recursive: true })
    fs.copyFileSync(getIconPath(), iconDst)
  } catch (e) { console.warn('[ICON] copy failed:', e.message) }

  const execLine = app.isPackaged
    ? (process.env.APPIMAGE || process.execPath)
    : `bash -c "cd ${path.join(__dirname, '..')} && npm start"`
  const desktopFile = path.join(homeDir, '.local', 'share', 'applications', 'haleph.desktop')
  try {
    fs.mkdirSync(path.dirname(desktopFile), { recursive: true })
    fs.writeFileSync(desktopFile, `[Desktop Entry]
Name=HALeph
Comment=Project orchestrator
Exec=${execLine}
Icon=${iconDst}
Type=Application
Categories=Utility;
StartupWMClass=haleph
Terminal=false
`)
  } catch (e) { console.warn('[ICON] .desktop failed:', e.message) }
}

function show() {
  overlayWindow.show()
  overlayWindow.focus()
  overlayWindow.webContents.send('overlay-opened')
  isVisible = true
}

function hide() {
  overlayWindow.hide()
  isVisible = false
}

const toggle = () => (isVisible ? hide() : show())

/**
 * Build the whole shell: overlay window (right edge, 55% height), tray,
 * shortcut. Call once from app.whenReady().
 */
function create() {
  app.setAppUserModelId('ar.haleph.app')
  installDesktopFile()

  const { width, height } = screen.getPrimaryDisplay().workAreaSize
  const overlayHeight = Math.round(height * 0.55)

  overlayWindow = new BrowserWindow({
    width: 400,
    height: overlayHeight,
    x: width - 400,
    y: height - overlayHeight,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  overlayWindow.loadFile(path.join(__dirname, '..', 'ui', 'index.html'))
  overlayWindow.hide()

  const iconImage = nativeImage.createFromPath(getIconPath())
  tray = new Tray(iconImage.isEmpty() ? nativeImage.createEmpty() : iconImage.resize({ width: 22, height: 22 }))
  tray.setToolTip('HALeph')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir HALeph (Ctrl+Alt+Space)', click: toggle },
    { type: 'separator' },
    { label: 'Salir', click: () => app.quit() }
  ]))
  tray.on('click', toggle)

  globalShortcut.register('CommandOrControl+Alt+Space', toggle)

  // Tray-first behavior: after the first run the app starts hidden in the
  // tray; the window opens on demand (tray click or shortcut).
  const store = require('./store')
  if (store.isFirstLaunch()) setTimeout(show, 800)
}

module.exports = { create, toggle, hide }
