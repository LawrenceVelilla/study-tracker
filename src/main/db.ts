import Database from 'better-sqlite3'
import { blockOn, coreMinutes } from '../shared/schedule'
import type { BlockRecord, BlockStatus, ISODate, Plan, Problem, ProblemResult, Video } from '../shared/types'
import { isRealDate } from './plan'

const SCHEMA = `
  CREATE TABLE blocks (
    date TEXT PRIMARY KEY CHECK (length(date) = 10),
    status TEXT NOT NULL CHECK (status IN ('started', 'done', 'partial', 'missed', 'off')),
    minutes_done INTEGER NOT NULL CHECK (minutes_done >= 0 AND (minutes_done > 0) = (status IN ('done', 'partial'))),
    reason TEXT NOT NULL CHECK (length(reason) <= 300),
    started_at TEXT,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE problems (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL CHECK (length(date) = 10),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    topic TEXT NOT NULL CHECK (length(topic) <= 100),
    result TEXT NOT NULL CHECK (result IN ('alone', 'help', 'missed'))
  ) STRICT;
  CREATE TABLE ticks (id TEXT PRIMARY KEY) STRICT;
  PRAGMA user_version = 1;
`
const ADD_VIDEOS = `
  CREATE TABLE videos (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL CHECK (length(date) = 10),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    description TEXT NOT NULL CHECK (length(description) <= 2000),
    tags TEXT NOT NULL CHECK (json_valid(tags)),
    file TEXT NOT NULL UNIQUE
  ) STRICT;
  PRAGMA user_version = 2;
`

const STATUSES: unknown[] = ['planned', 'started', 'done', 'partial', 'missed', 'off']
const RESULTS: unknown[] = ['alone', 'help', 'missed']

function text(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string') throw new Error(`${what} must be text.`)
  const trimmed = value.trim()
  if (trimmed.length > max) throw new Error(`${what} can be at most ${max} characters.`)
  return trimmed
}

export function openDb(path: string, plan: Plan) {
  const db = new Database(path)
  try {
    const version = db.pragma('user_version', { simple: true }) as number
    if (version > 2) throw new Error('This data was saved by a newer version of Study Tracker.')
    db.pragma('journal_mode = WAL')
    db.transaction(() => {
      if (version < 1) db.exec(SCHEMA)
      if (version < 2) db.exec(ADD_VIDEOS)
    })()
  } catch (error) {
    db.close()
    throw error
  }

  const selectBlocks = db.prepare<[], BlockRecord>(
    'SELECT date, status, minutes_done AS minutesDone, reason FROM blocks ORDER BY date',
  )
  const selectProblems = db.prepare<[], Problem>('SELECT id, date, name, topic, result FROM problems ORDER BY id')
  const selectTicks = db.prepare<[], string>('SELECT id FROM ticks ORDER BY id').pluck()
  const selectVideos = db.prepare<[], Omit<Video, 'tags'> & { tags: string }>('SELECT * FROM videos ORDER BY id')
  const saveBlock = db.prepare(`
    INSERT INTO blocks (date, status, minutes_done, reason, started_at, updated_at)
    VALUES (@date, @status, @minutes, @reason, CASE @status WHEN 'started' THEN datetime('now') END, datetime('now'))
    ON CONFLICT (date) DO UPDATE SET status = excluded.status, minutes_done = excluded.minutes_done,
      reason = excluded.reason, started_at = coalesce(started_at, excluded.started_at), updated_at = excluded.updated_at
  `)

  // Arguments come over IPC, so their TypeScript types are only a promise. Check everything.
  return {
    blocks: () => selectBlocks.all(),
    problems: () => selectProblems.all(),
    ticks: () => selectTicks.all(),
    videos: (): Video[] => selectVideos.all().map((v) => ({ ...v, tags: JSON.parse(v.tags) })),
    close: () => {
      db.close()
    },

    setBlock(date: ISODate, status: BlockStatus, opts?: { minutesDone?: number; reason?: string }): void {
      if (!isRealDate(date)) throw new Error('That is not a real date.')
      const block = blockOn(plan, date)
      if (!block) throw new Error('There is no study block on that day.')
      if (!STATUSES.includes(status)) throw new Error('That is not a known block status.')
      const reason = text(opts?.reason ?? '', 'The reason', 300)
      if (status === 'planned') {
        db.prepare('DELETE FROM blocks WHERE date = ?').run(date)
        return
      }
      const core = coreMinutes(block)
      let minutes = status === 'done' ? core : 0
      if (status === 'partial') {
        const given = opts?.minutesDone
        if (typeof given !== 'number' || !Number.isInteger(given) || given < 1 || given >= core) {
          throw new Error(`Minutes done must be a whole number from 1 to ${core - 1}.`)
        }
        minutes = given
      }
      saveBlock.run({ date, status, minutes, reason })
    },

    addProblem(p: { name: string; topic: string; result: ProblemResult }, date: ISODate): void {
      if (!isRealDate(date)) throw new Error('That is not a real date.')
      const name = text(p?.name, 'The problem name', 200)
      if (!name) throw new Error('Enter a problem name.')
      const topic = text(p.topic, 'The topic', 100)
      if (!RESULTS.includes(p.result)) throw new Error('Choose how the problem went.')
      db.prepare('INSERT INTO problems (date, name, topic, result) VALUES (?, ?, ?, ?)').run(date, name, topic, p.result)
    },

    deleteProblem(id: number): void {
      if (!Number.isSafeInteger(id)) throw new Error('That is not a valid problem.')
      db.prepare('DELETE FROM problems WHERE id = ?').run(id)
    },

    addVideo(v: { title: string; description: string; tags: string[] }, file: string, date: ISODate): void {
      const title = text(v?.title, 'The title', 200)
      if (!title) throw new Error('Enter a title.')
      const description = text(v.description, 'The description', 2000)
      if (!Array.isArray(v.tags)) throw new Error('Tags must be a list.')
      const tags = [...new Set(v.tags.map((t) => text(t, 'A tag', 40)).filter(Boolean))]
      if (tags.length > 10) throw new Error('A video can have up to 10 tags.')
      db.prepare('INSERT INTO videos (date, title, description, tags, file) VALUES (?, ?, ?, ?, ?)')
        .run(date, title, description, JSON.stringify(tags), file)
    },

    deleteVideo(id: number): void {
      db.prepare('DELETE FROM videos WHERE id = ?').run(id)
    },

    setTick(id: string, done: boolean): void {
      if (!plan.checkpoints.some((c) => c.items.some((_, i) => `${c.date}:${i}` === id))) {
        throw new Error('That checkpoint item is not in the plan.')
      }
      if (typeof done !== 'boolean') throw new Error('A checkpoint item is either done or not done.')
      db.prepare(done ? 'INSERT OR IGNORE INTO ticks (id) VALUES (?)' : 'DELETE FROM ticks WHERE id = ?').run(id)
    },
  }
}
