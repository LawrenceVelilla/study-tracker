import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { describeNow } from '../src/main/agent'
import { parsePlan } from '../src/main/plan'

const plan = parsePlan(readFileSync('seed/plan.json', 'utf8'))
const at = (now: string, blocks: Parameters<typeof describeNow>[0]['blocks'] = []) =>
  describeNow({ plan, blocks, problems: [], videos: [], ticks: [`${plan.checkpoints[0].date}:0`], clockOffsetMs: 0, helperConnected: false }, new Date(now))

test('describes the days around now, with status and without the reason for a day off', () => {
  const text = at('2027-01-20T19:30:00-06:00', [
    { date: '2027-01-18', status: 'partial', minutesDone: 60, reason: '' },
    { date: '2027-01-19', status: 'off', minutesDone: 0, reason: 'private' },
  ])
  expect(text).toMatch(/Now: Wednesday, January 20, 2027 at 7:30/)
  expect(text).toMatch(/2027-01-17 Sun: .*\[not answered\]/)
  expect(text).toMatch(/2027-01-18 Mon: .*\[partial, 60 of 150 min\]/)
  expect(text).toMatch(/2027-01-19 Tue: .*\[off\]/)
  expect(text).toMatch(/2027-01-20 Wed \(today\): .*\[planned\]/)
  expect(text).toMatch(/2027-01-22 Fri: free day/)
  expect(text).toContain(`[done] ${plan.checkpoints[0].items[0]}`)
  expect(text).not.toContain('private')
})

test('works before the plan starts', () => {
  expect(at('2026-12-31T12:00:00-06:00')).toMatch(/2026-12-31 Thu \(today\): outside the plan/)
})
