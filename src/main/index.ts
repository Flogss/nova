import { Resolver, resolve4, resolveMx, resolveNs } from 'node:dns/promises'
import { app, BrowserWindow, clipboard, dialog, Menu, screen, session, shell, type IpcMainInvokeEvent } from 'electron'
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
const sheets = new Map<string, BrowserWindow>()
const mails = new Map<string, BrowserWindow>()
// Fenêtres de l'app (API autorisée) ; les boîtes mail n'en font pas partie.
const windows = () => [win, ...toasts.values(), ...sheets.values()].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())

/** Une seule fenêtre par fiche ou par boîte mail : la rouvrir la ramène devant. */
function reuse(map: Map<string, BrowserWindow>, id: string) {
  const w = map.get(id)
  if (!w || w.isDestroyed()) return false
  if (w.isMinimized()) w.restore()
  w.focus()
  return true
}

// Boîtes mail sans profil : un Chrome ordinaire aux yeux des sites (ni « Electron » ni nom d'app).
const OS_UA = process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64'
const CHROME_UA = `Mozilla/5.0 (${OS_UA}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split('.')[0]}.0.0.0 Safari/537.36`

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
    // Fenêtre au premier plan : la fiche à part peut aussi ajouter des documents.
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() ?? win!, { title: 'Ajouter des documents', properties: ['openFile', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  },
  trashItem: (p) => shell.trashItem(p),
  async chooseChrome() {
    const filters = process.platform === 'win32' ? [{ name: 'Google Chrome', extensions: ['exe'] }] : undefined
    const r = await dialog.showOpenDialog(win!, { title: 'Google Chrome', properties: ['openFile'], filters })
    return r.canceled ? undefined : r.filePaths[0]
  },
  openSheetWindow(id, name) {
    if (reuse(sheets, id)) return
    const w = new BrowserWindow({ width: 400, height: 640, minWidth: 340, minHeight: 420, show: false, title: `Fiche · ${name}`, backgroundColor: '#0e121a', webPreferences })
    w.setAlwaysOnTop(true, 'floating')
    w.once('ready-to-show', () => w.show())
    w.on('closed', () => sheets.get(id) === w && sheets.delete(id))
    sheets.set(id, w)
    void load(w, { view: 'sheet', profile: id })
  },
  openMailWindow(id, email, url) {
    if (reuse(mails, id)) return
    // Session persistante propre à chaque boîte : on y reste connecté, sans mélange avec les autres.
    const ses = session.fromPartition(`persist:mail-${id}`)
    ses.setUserAgent(CHROME_UA)
    ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false))
    const w = new BrowserWindow({ width: 1180, height: 820, title: email, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } })
    w.on('page-title-updated', (e) => e.preventDefault())
    w.on('closed', () => mails.get(id) === w && mails.delete(id))
    mails.set(id, w)
    void w.loadURL(url)
  },
  async resolveMx(d, fresh) {
    // Les caches DNS gardent l'ancien réglage jusqu'à une heure : on demande aux serveurs du domaine eux-mêmes.
    const ns = fresh ? await resolveNs(d).catch(() => []) : []
    const ips = (await Promise.all(ns.slice(0, 2).map((n) => resolve4(n).catch(() => [])))).flatMap((x) => x.slice(0, 1))
    if (ips.length) {
      const direct = new Resolver({ timeout: 3000, tries: 1 })
      direct.setServers(ips)
      try {
        return await direct.resolveMx(d)
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENODATA') return [] // plus aucun serveur mail ; sinon, réseau qui bloque ces demandes
      }
    }
    return resolveMx(d)
  },
  copyText: (t) => clipboard.writeText(t),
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
  // Boîtes mail (session à part, sans preload donc sans API) : pages et fenêtres https uniquement.
  if (wc.session !== session.defaultSession) {
    wc.setWindowOpenHandler(({ url }) => (url.startsWith('https://') ? { action: 'allow' } : { action: 'deny' }))
    wc.on('will-navigate', (ev, url) => {
      if (!url.startsWith('https://')) ev.preventDefault()
    })
    return
  }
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
  // Pages de l'app : seule la copie (boutons « Copier ») est permise, tout le reste est refusé.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'))
  core = createCore(host)
  registerIpc(core, trusted)
  createWindow()
})
