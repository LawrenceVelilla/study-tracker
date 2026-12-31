import { app } from 'electron'
import { execFile } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { KEY_NAMES, type Keys } from './models'

// ponytail: the project folder. A packaged app has none, so packaging needs another place for this.
const PATH = process.env.STUDY_TRACKER_KEYS ?? join(app.getAppPath(), '.env')

const TEMPLATE = `# API keys for the Study Tracker helper. Fill in the ones you have, save, and go back to the app.
# This file is plain text: don't share it or commit it.
${KEY_NAMES.map((name) => `${name}=`).join('\n')}
`

/** Read fresh each time, so an edit works without a restart. Never put in process.env, where child processes would see them. */
export function readKeys(): Keys {
  try {
    return parseEnv(readFileSync(PATH, 'utf8'))
  } catch {
    return {}
  }
}

/** Opens the key file in the default text editor, making it first if needed. */
export function openKeys(): void {
  try {
    writeFileSync(PATH, TEMPLATE, { flag: 'wx', mode: 0o600 }) // wx never overwrites
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  execFile('open', ['-t', PATH], () => {})
}
