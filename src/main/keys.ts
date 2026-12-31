import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseEnv } from 'node:util'
import { KEY_NAMES, type Keys } from './models'

// Outside the project, so it can't be committed, and every copy of the app shares it.
const PATH = process.env.STUDY_TRACKER_KEYS ?? join(homedir(), '.config/study-tracker/.env')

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
  mkdirSync(dirname(PATH), { recursive: true, mode: 0o700 })
  try {
    writeFileSync(PATH, TEMPLATE, { flag: 'wx', mode: 0o600 }) // wx never overwrites
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  execFile('open', ['-t', PATH], () => {})
}
