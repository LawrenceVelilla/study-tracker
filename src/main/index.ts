import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { localDate } from '../shared/schedule'
import type { AppState, TrackerApi } from '../shared/types'
import { createAgent } from './agent'
import { openDb } from './db'
import { keyStore } from './gemini'
import { parsePlan } from './plan'
import { videoStore } from './videos'

// Before the lock: Electron keeps the lock in userData, so each data folder gets its own.
const dataDir = process.env.STUDY_TRACKER_DATA
if (dataDir) {
  mkdirSync(resolve(dataDir), { recursive: true })
  app.setPath('userData', resolve(dataDir))
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

function openWindow(): void {
  const win = new BrowserWindow({
    width: 1040, height: 900, minWidth: 720, minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#F6F4EC',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => {
    // The dev server reloads the page by navigating to the same address.
    if (event.url !== win.webContents.getURL()) event.preventDefault()
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl && !app.isPackaged) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

function start(): void {
  const planPath = join(app.getAppPath(), 'seed/plan.json')
  let plan
  try {
    plan = parsePlan(readFileSync(planPath, 'utf8'))
  } catch (error) {
    dialog.showErrorBox('The study plan has a problem', `${message(error)}\n\nFix this file, then open Study Tracker again:\n${planPath}\n\nYour saved progress has not been touched.`)
    return app.exit(1)
  }

  const fakeNow = process.env.STUDY_TRACKER_NOW
  const clockOffsetMs = fakeNow ? Date.parse(fakeNow) - Date.now() : 0
  if (Number.isNaN(clockOffsetMs)) {
    dialog.showErrorBox('Study Tracker could not start', `STUDY_TRACKER_NOW is not a valid time: ${fakeNow}`)
    return app.exit(1)
  }

  const dbPath = join(app.getPath('userData'), 'study-tracker.db')
  let db: ReturnType<typeof openDb>
  try {
    db = openDb(dbPath, plan)
  } catch (error) {
    dialog.showErrorBox('Study Tracker could not open your saved progress', `${message(error)}\n\n${dbPath}`)
    return app.exit(1)
  }
  app.on('will-quit', () => db.close())

  const key = keyStore(join(app.getPath('userData'), 'gemini-key'))
  const videos = videoStore(join(app.getPath('userData'), 'videos'))
  const state = (): AppState => ({ plan, blocks: db.blocks(), problems: db.problems(), videos: db.videos(), ticks: db.ticks(), clockOffsetMs, helperConnected: key.connected() })
  const now = () => new Date(Date.now() + clockOffsetMs)
  const today = () => localDate(now(), plan.timeZone)
  const handle = <K extends Exclude<keyof TrackerApi, 'ask' | 'addVideo'>>(name: K, run: (...args: Parameters<TrackerApi[K]>) => void | Promise<void>) =>
    ipcMain.handle(`tracker:${name}`, async (_event, ...args) => {
      await run(...(args as Parameters<TrackerApi[K]>))
      return state()
    })
  handle('getState', () => {})
  handle('setBlock', (date, status, opts) => db.setBlock(date, status, opts))
  handle('addProblem', (problem) => db.addProblem(problem, today()))
  handle('deleteProblem', (id) => db.deleteProblem(id))
  handle('setTick', (id, done) => db.setTick(id, done))
  ipcMain.handle('tracker:addVideo', async (_event, path, details) => {
    await videos.add(path, (file) => db.addVideo(details, file, today()))
    return state()
  })
  handle('deleteVideo', async (id) => {
    const video = db.videos().find((v) => v.id === id)
    if (!video) return
    await videos.trash(video.file)
    db.deleteVideo(video.id)
  })
  handle('connectHelper', (input) => key.save(input))
  const ask = createAgent(key.read)
  ipcMain.handle('tracker:ask', (event, question) =>
    ask(question, state(), now(), (text) => {
      if (!event.sender.isDestroyed()) event.sender.send('tracker:ask-text', text)
    }))

  openWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWindow()
  })
}

if (app.requestSingleInstanceLock()) {
  nativeTheme.themeSource = 'light'
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (!win) return void (app.isReady() && openWindow())
    if (win.isMinimized()) win.restore()
    win.focus()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  void app.whenReady().then(start)
} else {
  app.quit()
}
