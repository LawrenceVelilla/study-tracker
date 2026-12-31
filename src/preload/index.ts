import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AppState, TrackerApi } from '../shared/types'

async function call<T = AppState>(name: keyof TrackerApi, ...args: unknown[]): Promise<T> {
  try {
    return await ipcRenderer.invoke(`tracker:${name}`, ...args)
  } catch (error) {
    // Electron wraps the message as: Error invoking remote method 'x': Error: message
    throw new Error((error as Error).message.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, ''))
  }
}

const tracker: TrackerApi = {
  getState: () => call('getState'),
  setBlock: (date, status, opts) => call('setBlock', date, status, opts),
  addProblem: (p) => call('addProblem', p),
  deleteProblem: (id) => call('deleteProblem', id),
  setTick: (id, done) => call('setTick', id, done),
  // Only a file the user picked has a path, so the window can't name one itself.
  addVideo: (file, details) => call('addVideo', webUtils.getPathForFile(file), details),
  deleteVideo: (id) => call('deleteVideo', id),
  connectHelper: (key) => call('connectHelper', key),
  ask: async (question, onText) => {
    const listener = (_event: unknown, text: string) => onText(text)
    ipcRenderer.on('tracker:ask-text', listener)
    try {
      await call<void>('ask', question)
    } finally {
      ipcRenderer.off('tracker:ask-text', listener)
    }
  },
}

contextBridge.exposeInMainWorld('tracker', tracker)
