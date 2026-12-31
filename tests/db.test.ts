import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import seed from '../seed/plan.json'
import Database from 'better-sqlite3'
import { openDb } from '../src/main/db'
import type { Plan } from '../src/shared/types'

const plan = seed as unknown as Plan
const D = '2027-01-20'
let dir: string
let db: ReturnType<typeof openDb>
const open = () => openDb(join(dir, 'test.db'), plan)
const snap = () => ({ blocks: db.blocks(), problems: db.problems(), ticks: db.ticks() })
const reopen = () => { db.close(); db = open() }

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'study-tracker-db-')); db = open() })
afterEach(() => { try { db.close() } finally { rmSync(dir, { recursive: true, force: true }) } })

describe('blocks', () => {
  it('starts empty', () => expect(snap()).toEqual({ blocks: [], problems: [], ticks: [] }))
  it('sets the minutes for each status', () => {
    db.setBlock(D, 'started'); expect(db.blocks()).toMatchObject([{ date: D, status: 'started', minutesDone: 0 }])
    db.setBlock(D, 'done'); expect(db.blocks()).toMatchObject([{ status: 'done', minutesDone: 150 }])
    db.setBlock(D, 'partial', { minutesDone: 40 }); expect(db.blocks()).toMatchObject([{ status: 'partial', minutesDone: 40 }])
    db.setBlock(D, 'off', { reason: 'sick' }); expect(db.blocks()).toEqual([{ date: D, status: 'off', minutesDone: 0, reason: 'sick' }])
    db.setBlock(D, 'missed'); expect(db.blocks()).toMatchObject([{ status: 'missed', minutesDone: 0 }])
  })
  it('leaves lunch out of a done Saturday', () => {
    db.setBlock('2027-01-23', 'done'); expect(db.blocks()).toMatchObject([{ minutesDone: 240 }])
  })
  it('ignores minutes passed with a status that sets its own', () => {
    db.setBlock(D, 'done', { minutesDone: 5 }); expect(db.blocks()[0].minutesDone).toBe(150)
    db.setBlock(D, 'off', { minutesDone: 90 }); expect(db.blocks()[0].minutesDone).toBe(0)
  })
  it("removes the record on 'planned'", () => {
    db.setBlock(D, 'done'); db.setBlock(D, 'planned'); expect(db.blocks()).toEqual([])
  })
})

describe('problems and ticks', () => {
  it('adds and deletes problems', () => {
    db.addProblem({ name: 'Two Sum', topic: 'Arrays', result: 'alone' }, D)
    db.addProblem({ name: "Robert'); DROP TABLE problems;--", topic: 'Hashing', result: 'missed' }, D)
    const [a, b] = [...db.problems()].sort((x, y) => x.id - y.id)
    expect(a).toEqual({ id: a.id, date: D, name: 'Two Sum', topic: 'Arrays', result: 'alone' })
    expect(b.name).toBe("Robert'); DROP TABLE problems;--")
    db.deleteProblem(a.id)
    expect(db.problems()).toEqual([b])
  })
  it('ticks once, and unticks', () => {
    db.setTick('2027-02-28:0', true); db.setTick('2027-02-28:0', true)
    expect(db.ticks()).toEqual(['2027-02-28:0'])
    db.setTick('2027-02-28:0', false)
    expect(db.ticks()).toEqual([])
  })
})

it('persists after reopening', () => {
  db.setBlock(D, 'partial', { minutesDone: 40, reason: 'tired' })
  db.addProblem({ name: 'Two Sum', topic: 'Arrays', result: 'help' }, D)
  db.setTick('2027-08-29:4', true)
  const before = snap()
  reopen()
  expect(snap()).toEqual(before)
  expect(before).toMatchObject({ blocks: [{ minutesDone: 40, reason: 'tired' }], problems: [{ result: 'help' }], ticks: ['2027-08-29:4'] })
})

describe('invalid input is rejected with nothing written', () => {
  const ok = { name: 'Two Sum', topic: 'Arrays', result: 'alone' }
  const bad: [string, (d: any) => unknown][] = [
    ['Friday', (d) => d.setBlock('2027-01-22', 'done')],
    ['before the plan', (d) => d.setBlock('2027-01-03', 'done')],
    ['after the plan', (d) => d.setBlock('2027-08-30', 'done')],
    ['malformed date', (d) => d.setBlock('2027-1-20', 'done')],
    ['impossible date', (d) => d.setBlock('2027-02-30', 'done')],
    ['timestamp as date', (d) => d.setBlock('2027-01-20T00:00:00Z', 'done')],
    ['null date', (d) => d.setBlock(null, 'done')],
    ['unknown status', (d) => d.setBlock(D, 'skipped')],
    ['missing status', (d) => d.setBlock(D, undefined)],
    ['partial without minutes', (d) => d.setBlock(D, 'partial')],
    ['negative minutes', (d) => d.setBlock(D, 'partial', { minutesDone: -1 })],
    ['NaN minutes', (d) => d.setBlock(D, 'partial', { minutesDone: NaN })],
    ['infinite minutes', (d) => d.setBlock(D, 'partial', { minutesDone: Infinity })],
    ['string minutes', (d) => d.setBlock(D, 'partial', { minutesDone: '40' })],
    ['absurd minutes', (d) => d.setBlock(D, 'partial', { minutesDone: 10000 })],
    ['non-string reason', (d) => d.setBlock(D, 'off', { reason: { a: 1 } })],
    ['empty problem name', (d) => d.addProblem({ ...ok, name: '' }, D)],
    ['blank problem name', (d) => d.addProblem({ ...ok, name: '   ' }, D)],
    ['non-string problem name', (d) => d.addProblem({ ...ok, name: 5 }, D)],
    ['non-string topic', (d) => d.addProblem({ ...ok, topic: null }, D)],
    ['unknown result', (d) => d.addProblem({ ...ok, result: 'solved' }, D)],
    ['missing problem', (d) => d.addProblem(undefined, D)],
    ['malformed problem date', (d) => d.addProblem(ok, 'today')],
    ['tick on an unknown checkpoint', (d) => d.setTick('2027-02-27:0', true)],
    ['tick past the last item', (d) => d.setTick('2027-02-28:3', true)],
    ['negative tick index', (d) => d.setTick('2027-02-28:-1', true)],
    ['garbage tick', (d) => d.setTick('nope', true)],
    ['non-string tick', (d) => d.setTick(3, true)],
    ['non-integer problem id', (d) => d.deleteProblem('1 OR 1=1')]
  ]
  it.each(bad)('%s', (_, run) => {
    db.setBlock('2027-01-19', 'done')
    db.addProblem({ name: 'Keep me', topic: 'Arrays', result: 'alone' }, '2027-01-19')
    db.setTick('2027-02-28:1', true)
    const before = snap()
    expect.soft(() => run(db)).toThrow(Error)
    expect(snap()).toEqual(before)
    reopen()
    expect(snap()).toEqual(before)
  })
})

describe('videos', () => {
  const details = { title: ' LeetCode 3 ', description: 'Slow start', tags: ['sliding window', ' redo ', 'redo', ''] }
  it('adds, tidies and deletes', () => {
    db.addVideo(details, 'a.mp4', D)
    expect(db.videos()).toEqual([{ id: 1, date: D, title: 'LeetCode 3', description: 'Slow start', tags: ['sliding window', 'redo'], file: 'a.mp4' }])
    db.deleteVideo(1)
    expect(db.videos()).toEqual([])
  })
  it('needs a title and at most 10 tags', () => {
    expect(() => db.addVideo({ ...details, title: ' ' }, 'a.mp4', D)).toThrow('title')
    expect(() => db.addVideo({ ...details, tags: [...'abcdefghijk'] }, 'a.mp4', D)).toThrow('10 tags')
  })
  it('upgrades saved progress from before videos, keeping everything', () => {
    db.setBlock(D, 'done')
    db.addProblem({ name: 'Two Sum', topic: 'Arrays', result: 'alone' }, D)
    const before = snap()
    db.close()
    const old = new Database(join(dir, 'test.db'))
    old.exec('DROP TABLE videos; PRAGMA user_version = 1;')
    old.close()
    db = open()
    expect(snap()).toEqual(before)
    db.addVideo(details, 'a.mp4', D)
    expect(db.videos()).toHaveLength(1)
  })
})
