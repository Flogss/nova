import { app, BrowserWindow, dialog, Menu, screen, session, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_NAME, FILE_EXT } from '../shared/brand'
import { createCore, type Core, type Host } from './core'
import { registerIpc } from './ipc'
import { seal, unseal } from './store/secrets'

if (!app.requestSingleInstanceLock()) app.exit(0)

const DEV_URL = process.env.ELECTRON_RENDERER_URL
const INDEX = join(__dirname, '../renderer/index.html')
const INDEX_URL = pathToFileURL(INDEX).href
// Seules nos propres pages (serveur de dev ou index.html empaqueté) peuvent parler au processus principal.
const isAppUrl = (url: string) => (DEV_URL ? URL.canParse(url) && new URL(url).origin === new URL(DEV_URL).origin : url.split(/[?#]/)[0] === INDEX_URL)

const webPreferences = { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }

let win: BrowserWindow | null = null
let core: Core | undefined
const toasts = new Map<string, BrowserWindow>()
const windows = () => [win, ...toasts.values()].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())

function load(w: BrowserWindow, query: Record<string, string> = {}) {
  const search = new URLSearchParams(query).toString()
  return DEV_URL ? w.loadURL(search ? `${DEV_URL}?${search}` : DEV_URL) : w.loadFile(INDEX, { search })
}

const host: Host = {
  dataDir: app.getPath('userData'),
  version: app.getVersion(),
  seal,
  unseal,
  display() {
    const d = screen.getPrimaryDisplay()
    return { screen: d.size, workArea: d.workAreaSize }
  },
  pushState: (s) => windows().forEach((w) => w.webContents.send('state', s)),
  pushEvent: (e) => windows().forEach((w) => w.webContents.send('event', e)),
  /** Toast « empreinte » : petite fenêtre transparente posée sur la fenêtre Chrome, sans prendre le focus. */
  showToast(id, bounds) {
    host.closeToast(id)
    const w = new BrowserWindow({
      ...bounds, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      focusable: false, skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true, webPreferences,
    })
    w.setAlwaysOnTop(true, 'floating')
    w.once('ready-to-show', () => w.showInactive())
    w.on('closed', () => toasts.get(id) === w && toasts.delete(id))
    toasts.set(id, w)
    void load(w, { view: 'toast', profile: id })
  },
  closeToast(id) {
    const w = toasts.get(id)
    toasts.delete(id)
    if (w && !w.isDestroyed()) w.close()
  },
  async saveFile(name) {
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), name), filters: [{ name: APP_NAME, extensions: [FILE_EXT] }] })
    return r.canceled ? undefined : r.filePath
  },
  async openFile() {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: APP_NAME, extensions: [FILE_EXT] }] })
    return r.canceled ? undefined : r.filePaths[0]
  },
  async openFiles() {
    const r = await dialog.showOpenDialog(win!, { title: 'Ajouter des documents', properties: ['openFile', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  },
  trashItem: (p) => shell.trashItem(p),
  async chooseChrome() {
    const filters = process.platform === 'win32' ? [{ name: 'Google Chrome', extensions: ['exe'] }] : undefined
    const r = await dialog.showOpenDialog(win!, { title: 'Google Chrome', properties: ['openFile'], filters })
    return r.canceled ? undefined : r.filePaths[0]
  },
  openPath: (p) => void shell.openPath(p),
  openUrl: (u) => void shell.openExternal(u),
  popupMenu(items) {
    if (!win) return
    const template = items.map((i) => (i.separator ? { type: 'separator' as const } : { label: i.label, enabled: i.enabled ?? true, click: i.click }))
    Menu.buildFromTemplate(template).popup({ window: win })
  },
}

const trusted = (e: IpcMainInvokeEvent) => !!e.senderFrame && isAppUrl(e.senderFrame.url) && windows().some((w) => w.webContents === e.sender)

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1100, minHeight: 700, show: false, title: APP_NAME, backgroundColor: '#0e121a',
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 12 } } : { titleBarOverlay: { color: '#0a0c12', symbolColor: '#a1a1aa', height: 36 } }),
    webPreferences,
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => {
    win = null
    app.quit()
  })
  void load(win)
}

// Aucune fenêtre ni navigation hors de l'app ; les liens https s'ouvrent dans le navigateur par défaut.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  wc.on('will-navigate', (ev, url) => {
    if (!isAppUrl(url)) ev.preventDefault()
  })
})

app.on('second-instance', () => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.focus()
})

// Fermeture propre : robots annulés, fenêtres Chrome fermées (5 s max), base écrite.
let quitting = false
app.on('before-quit', (e) => {
  if (quitting || !core) return
  e.preventDefault()
  quitting = true
  void core.shutdown().finally(() => app.quit())
})
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
  core = createCore(host)
  registerIpc(core, trusted)
  createWindow()
})
