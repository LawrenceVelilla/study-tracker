import { describe, expect, it } from 'vitest'
import seed from '../seed/plan.json'
import type { BlockRecord, BlockStatus, Plan, Problem, ProblemResult } from '../src/shared/types'
import {
  activityGrid, addDays, blockOn, coreMinutes, isoWeekday, leetcodeGrid, leetcodeTotal, localDate, mondayOf,
  nextCheckpoint, nextTarget, nowView, periodOn, taskOn, topicsOn, weekCore, zonedToUtc
} from '../src/shared/schedule'

const plan = seed as unknown as Plan
// Independent date maths, so the module under test isn't its own oracle.
const plus = (d: string, n: number) => new Date(Date.parse(d + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10)
const allDates = Array.from({ length: 238 }, (_, i) => plus('2027-01-04', i))
const rec = (date: string, status: BlockStatus, minutesDone = 0): BlockRecord => ({ date, status, minutesDone, reason: '' })
const prob = (id: number, date: string, result: ProblemResult = 'alone'): Problem => ({ id, date, name: `p${id}`, topic: 'Arrays', result })
const at = (s: string) => new Date(s + '-06:00')

describe('seed', () => {
  it('has 8 contiguous periods covering the plan', () => {
    expect(plan.periods).toHaveLength(8)
    expect([plan.start, plan.end]).toEqual(['2027-01-04', '2027-08-29'])
    expect(plan.periods[0].start).toBe(plan.start)
    expect(plan.periods[7].end).toBe(plan.end)
    plan.periods.slice(1).forEach((p, i) => expect(p.start).toBe(plus(plan.periods[i].end, 1)))
  })
  it('has 16.5 core hours, Friday off and the six series', () => {
    expect(plan.schedule.reduce((n, b) => n + coreMinutes(b), 0)).toBe(990)
    expect(plan.schedule.map((b) => b.day)).toEqual([1, 2, 3, 4, 6, 7])
    expect(plan.schedule.map((b) => b.seriesId)).toEqual([
      'cq1k0dbjgkn097ru83gsa7k0bs', 'j2m3lp6sr66relop4husamnjl4', '19rntm6l567ghj418mpuqbmldo',
      'l490pcob30haleb7oca8bvhr40', 'j69gh1dumt6c3rllpqrbi1ilsc', 'i66m66egh91ot11aavmidbqppk'
    ])
  })
  it('gives the right block on every date except Fridays', () => {
    expect(allDates.at(-1)).toBe('2027-08-29')
    allDates.forEach((d, i) => {
      const day = (i % 7) + 1
      expect(blockOn(plan, d)?.day ?? null, d).toBe(day === 5 ? null : day)
    })
    expect(blockOn(plan, '2027-01-03')).toBeNull()
    expect(blockOn(plan, '2027-08-30')).toBeNull()
  })
})

describe('dates', () => {
  it.each([
    ['America/Edmonton', '2027-01-04', '19:00', '2027-01-05T01:00:00.000Z'],
    ['America/Edmonton', '2027-07-05', '19:00', '2027-07-06T01:00:00.000Z'],
    ['America/Edmonton', '2027-03-14', '10:30', '2027-03-14T16:30:00.000Z'],
    ['America/Edmonton', '2027-11-08', '19:00', '2027-11-09T01:00:00.000Z'],
    ['America/Toronto', '2027-03-13', '19:00', '2027-03-14T00:00:00.000Z'],
    ['America/Toronto', '2027-03-14', '01:30', '2027-03-14T06:30:00.000Z'],
    ['America/Toronto', '2027-03-14', '03:30', '2027-03-14T07:30:00.000Z'],
    ['America/Toronto', '2027-03-14', '19:00', '2027-03-14T23:00:00.000Z'],
    ['America/Toronto', '2027-11-06', '19:00', '2027-11-06T23:00:00.000Z'],
    ['America/Toronto', '2027-11-07', '00:30', '2027-11-07T04:30:00.000Z'],
    ['America/Toronto', '2027-11-07', '03:30', '2027-11-07T08:30:00.000Z'],
    ['America/Toronto', '2027-11-07', '19:00', '2027-11-08T00:00:00.000Z']
  ])('zonedToUtc %s %s %s', (tz, d, t, utc) => expect(zonedToUtc(d, t, tz).toISOString()).toBe(utc))
  it('localDate uses the zone, not UTC', () => {
    expect(localDate(new Date('2027-01-05T05:59:59Z'), 'America/Edmonton')).toBe('2027-01-04')
    expect(localDate(new Date('2027-01-05T06:00:00Z'), 'America/Edmonton')).toBe('2027-01-05')
  })
  it('does calendar arithmetic', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2027-03-13', 2)).toBe('2027-03-15')
    expect(isoWeekday('2027-01-04')).toBe(1)
    expect(isoWeekday('2027-01-10')).toBe(7)
    expect(mondayOf('2027-01-04')).toBe('2027-01-04')
    expect(mondayOf('2027-01-10')).toBe('2027-01-04')
  })
})

describe('topics', () => {
  it('follow the block type', () => {
    const p = plan.periods[0]
    expect(topicsOn(plan, '2027-01-04')).toEqual(p.algorithms)
    expect(topicsOn(plan, '2027-01-05')).toEqual(p.tuesday)
    expect(topicsOn(plan, '2027-01-06')).toEqual(p.algorithms)
    expect(topicsOn(plan, '2027-01-07')).toEqual(p.thursday)
    expect(topicsOn(plan, '2027-01-08')).toEqual([])
    expect(topicsOn(plan, '2027-01-09')).toEqual(p.saturday)
    expect(topicsOn(plan, '2027-01-10')).toEqual([])
  })
  it('switch exactly at period boundaries', () => {
    plan.periods.forEach((p) => {
      expect(periodOn(plan, p.start)?.label).toBe(p.label)
      expect(periodOn(plan, p.end)?.label).toBe(p.label)
      expect(topicsOn(plan, p.start)).toEqual(p.algorithms)
    })
    expect(periodOn(plan, '2027-01-03')).toBeNull()
    expect(periodOn(plan, '2027-08-30')).toBeNull()
  })
  it('gives January Saturdays their task', () => {
    for (const d of ['2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30']) expect(taskOn(plan, d)).toBe(plan.dayTasks[d])
    expect(taskOn(plan, '2027-01-09')).toContain('one-page design')
    expect(taskOn(plan, '2027-02-06')).toBeNull()
    expect(taskOn(plan, '2027-01-11')).toBeNull()
  })
})

describe('nowView', () => {
  const next = (date: string, startsAt: string) => ({ kind: 'next', date, startsAt: at(startsAt) })
  it('points at the first block before the plan', () =>
    expect(nowView(plan, [], at('2026-12-30T12:00:00'))).toMatchObject(next('2027-01-04', '2027-01-04T19:00:00')))
  it('is current from the exact start until just before the end', () => {
    const current = { kind: 'current', date: '2027-01-20', status: 'planned', endsAt: at('2027-01-20T21:30:00'), block: { day: 3 } }
    expect(nowView(plan, [], at('2027-01-20T18:59:59'))).toMatchObject(next('2027-01-20', '2027-01-20T19:00:00'))
    for (const t of ['19:00:00', '19:30:00', '21:29:59']) expect(nowView(plan, [], at(`2027-01-20T${t}`))).toMatchObject(current)
    expect(nowView(plan, [], at('2027-01-20T21:30:00'))).toMatchObject(next('2027-01-21', '2027-01-21T17:30:00'))
  })
  it('stays current once started', () =>
    expect(nowView(plan, [rec('2027-01-20', 'started')], at('2027-01-20T19:30:00'))).toMatchObject({ kind: 'current', status: 'started' }))
  it.each(['done', 'partial', 'missed', 'off'] as const)('moves on once answered: %s', (s) =>
    expect(nowView(plan, [rec('2027-01-20', s, 60)], at('2027-01-20T19:30:00'))).toMatchObject(next('2027-01-21', '2027-01-21T17:30:00')))
  it('skips several future blocks already answered', () =>
    expect(nowView(plan, [rec('2027-01-20', 'off'), rec('2027-01-21', 'off')], at('2027-01-20T12:00:00')))
      .toMatchObject(next('2027-01-23', '2027-01-23T10:30:00')))
  it('points at Saturday on Friday', () =>
    expect(nowView(plan, [], at('2027-01-22T19:30:00'))).toMatchObject(next('2027-01-23', '2027-01-23T10:30:00')))
  it('is finished after the last block', () => {
    expect(nowView(plan, [], at('2027-08-29T12:59:59')).kind).toBe('current')
    expect(nowView(plan, [], at('2027-08-29T13:00:00'))).toEqual({ kind: 'finished' })
    expect(nowView(plan, [rec('2027-08-29', 'done', 150)], at('2027-08-29T11:00:00'))).toEqual({ kind: 'finished' })
  })
})

describe('totals', () => {
  it("leaves Saturday's lunch out of the week", () => {
    expect(coreMinutes(blockOn(plan, '2027-01-09')!)).toBe(240)
    const blocks = [rec('2027-01-04', 'done', 150), rec('2027-01-05', 'partial', 40), rec('2027-01-06', 'missed'),
      rec('2027-01-09', 'done', 240), rec('2027-01-03', 'done', 150), rec('2027-01-11', 'done', 150)]
    expect(weekCore(plan, blocks, '2027-01-04')).toEqual({ done: 430, planned: 990 })
  })
  it('counts alone and help, not missed', () => {
    const ps = [prob(1, '2027-01-04'), prob(2, '2027-01-04', 'help'), prob(3, '2027-01-04', 'missed')]
    expect(leetcodeTotal(plan, ps)).toBe(2)
    expect(leetcodeTotal({ ...plan, leetcodeStartingTotal: 10 }, ps)).toBe(12)
  })
  it('finds the next target on and after its date', () => {
    expect(nextTarget(plan, '2027-01-31')).toEqual({ date: '2027-01-31', total: 25 })
    expect(nextTarget(plan, '2027-02-01')).toEqual({ date: '2027-02-28', total: 50 })
    expect(nextTarget(plan, '2027-08-29')?.total).toBe(200)
    expect(nextTarget(plan, '2027-08-30')).toBeNull()
  })
  it('finds the next checkpoint on and after its date', () => {
    expect(nextCheckpoint(plan, '2027-02-28')).toEqual({ ...plan.checkpoints[0], daysLeft: 0 })
    expect(nextCheckpoint(plan, '2027-03-01')).toEqual({ ...plan.checkpoints[1], daysLeft: 62 })
    expect(nextCheckpoint(plan, '2027-08-30')).toBeNull()
  })
})

describe('grids', () => {
  const today = '2027-01-20'
  const cell = (blocks: BlockRecord[], date: string) => activityGrid(plan, blocks, today).flat().find((c) => c.date === date)!
  const lc = (ps: Problem[], date: string) => leetcodeGrid(plan, ps, today).flat().find((c) => c.date === date)!
  it.each([['activity', activityGrid(plan, [], today)], ['leetcode', leetcodeGrid(plan, [], today)]])('%s is 34 weeks of 7 days', (_, g) => {
    expect(g).toHaveLength(34)
    g.forEach((w) => expect(w).toHaveLength(7))
    expect(g.flat().map((c) => c.date)).toEqual(allDates)
    expect(g.flat().every((c) => c.level === 0)).toBe(true)
  })
  it.each([[0, 0], [1, 1], [74, 1], [75, 2], [149, 2], [150, 3]])('activity: %i of 150 min is level %i', (min, level) =>
    expect(cell([rec('2027-01-13', 'partial', min)], '2027-01-13')).toMatchObject({ level, mark: 'none' }))
  it('activity: Saturday levels are out of 240', () => {
    for (const [m, level] of [[119, 1], [120, 2], [239, 2], [240, 3]]) expect(cell([rec('2027-01-16', 'partial', m)], '2027-01-16').level).toBe(level)
  })
  it.each([[1, 1], [2, 2], [3, 3], [5, 3]])('leetcode: %i problems is level %i', (n, level) =>
    expect(lc(Array.from({ length: n }, (_, i) => prob(i, '2027-01-13', 'missed')), '2027-01-13')).toMatchObject({ level, mark: 'none' }))
  it('applies mark precedence', () => {
    expect(cell([], today).mark).toBe('none')
    expect(cell([], '2027-01-21').mark).toBe('future')
    expect(cell([], '2027-01-15').mark).toBe('free')
    expect(cell([], '2027-01-22').mark).toBe('free')
    expect(cell([rec('2027-01-13', 'off')], '2027-01-13')).toMatchObject({ level: 0, mark: 'off' })
    expect(cell([rec('2027-01-21', 'off')], '2027-01-21').mark).toBe('off')
    expect(cell([rec('2027-01-21', 'done', 150)], '2027-01-21')).toMatchObject({ level: 3, mark: 'none' })
    expect(lc([], today).mark).toBe('none')
    expect(lc([], '2027-01-21').mark).toBe('future')
    expect(lc([], '2027-01-22').mark).toBe('free')
    expect(lc([prob(1, '2027-01-15')], '2027-01-15')).toMatchObject({ level: 1, mark: 'none' })
  })
  it('makes a missed day identical to an unanswered one', () =>
    expect(cell([rec('2027-01-13', 'missed')], '2027-01-13')).toEqual(cell([], '2027-01-13')))
  it('uses the contract labels', () => {
    expect(cell([rec('2027-01-13', 'done', 150)], '2027-01-13').label).toBe('Wed Jan 13: LeetCode, 150 of 150 min')
    expect(lc([prob(1, '2027-01-13'), prob(2, '2027-01-13')], '2027-01-13').label).toBe('Wed Jan 13: 2 problems')
  })
})
