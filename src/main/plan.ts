import { coreMinutes } from '../shared/schedule'
import type { Plan, ScheduleBlock } from '../shared/types'

export function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const ms = Date.parse(`${value}T00:00:00Z`)
  // The round trip rejects days like February 30, which Date rolls into March.
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(value)
}

type Json = Record<string, unknown>

function fail(where: string, problem: string): never {
  throw new Error(`${where} ${problem}.`)
}
function object(value: unknown, where: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(where, 'should be a group in { }')
  return value as Json
}
function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(where, 'should be a list in [ ]')
  return value
}
function strings(from: Json, keys: string[], where: string): void {
  for (const key of keys) if (typeof from[key] !== 'string') fail(`${where}: "${key}"`, 'is missing or is not text')
}
function stringList(value: unknown, where: string): void {
  if (list(value, where).some((item) => typeof item !== 'string')) fail(where, 'should contain only text')
}
function dates(from: Json, keys: string[], where: string): void {
  for (const key of keys) {
    if (!isRealDate(from[key])) fail(`${where}: "${key}"`, `should be a real date like 2027-01-04, not ${JSON.stringify(from[key])}`)
  }
}
function whole(from: Json, keys: string[], where: string): void {
  for (const key of keys) {
    if (!Number.isInteger(from[key]) || (from[key] as number) < 0) fail(`${where}: "${key}"`, 'should be a whole number, 0 or more')
  }
}
function oneOf(from: Json, key: string, allowed: string[], where: string): void {
  if (!allowed.includes(from[key] as string)) fail(`${where}: "${key}"`, `should be one of ${allowed.join(', ')}`)
}
/** The date lookups take the first match, so these lists must run in date order. */
function inOrder(rows: Json[], from: string, to: string, where: string): void {
  rows.forEach((row, i) => {
    if (i > 0 && (row[from] as string) <= (rows[i - 1][to] as string)) fail(`${where} ${i + 1}`, 'overlaps or comes before the one above it')
  })
}
function timeline(value: unknown, where: string): void {
  list(value, where).forEach((item, i) => {
    const at = `${where} ${i + 1}`
    const row = object(item, at)
    strings(row, ['what'], at)
    dates(row, ['start', 'end'].filter((key) => row[key] !== undefined), at)
    if (row.end !== undefined && (row.start === undefined || (row.end as string) < (row.start as string))) {
      fail(at, 'needs a start date on or before its end date')
    }
    if (row.estimate !== undefined && typeof row.estimate !== 'boolean') fail(`${at}: "estimate"`, 'should be true or false')
  })
}

/** Reads the hand-edited plan file. Throws an Error that names the first problem found. */
export function parsePlan(text: string): Plan {
  const plan = object(JSON.parse(text), 'The plan')
  strings(plan, ['timeZone'], 'The plan')
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: plan.timeZone as string })
  } catch {
    fail('The plan: "timeZone"', `is not a known time zone: ${plan.timeZone}`)
  }
  dates(plan, ['start', 'end'], 'The plan')
  if ((plan.start as string) > (plan.end as string)) fail('The plan', 'starts after it ends')
  whole(plan, ['leetcodeStartingTotal'], 'The plan')

  const days = new Set<unknown>()
  list(plan.schedule, 'schedule').forEach((item, i) => {
    const at = `schedule ${i + 1}`
    const block = object(item, at)
    whole(block, ['day', 'breakMinutes', 'extraLimitMinutes'], at)
    if ((block.day as number) < 1 || (block.day as number) > 7) fail(`${at}: "day"`, 'should be from 1 (Monday) to 7 (Sunday)')
    if (days.has(block.day)) fail(`${at}: "day"`, 'is already used by another block')
    days.add(block.day)
    oneOf(block, 'type', ['leetcode', 'java_sql', 'redo_ai', 'project', 'review'], at)
    strings(block, ['title', 'seriesId'], at)
    for (const key of ['coreStart', 'coreEnd', 'optionalStart', 'optionalEnd']) {
      if (typeof block[key] !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(block[key])) fail(`${at}: "${key}"`, 'should be a 24-hour time like 19:00')
    }
    if (coreMinutes(block as unknown as ScheduleBlock) <= 0) fail(at, 'has no core time left between its start, end and break')
    if ((block.optionalStart as string) > (block.optionalEnd as string)) fail(at, 'has optional time that ends before it starts')
  })

  const periods = list(plan.periods, 'periods').map((item, i) => {
    const at = `periods ${i + 1}`
    const period = object(item, at)
    dates(period, ['start', 'end'], at)
    if ((period.start as string) > (period.end as string)) fail(at, 'starts after it ends')
    strings(period, ['label'], at)
    for (const key of ['algorithms', 'tuesday', 'thursday', 'saturday']) stringList(period[key], `${at}: "${key}"`)
    return period
  })
  inOrder(periods, 'start', 'end', 'periods')

  const tasks = object(plan.dayTasks, 'dayTasks')
  for (const date of Object.keys(tasks)) if (!isRealDate(date)) fail(`dayTasks: "${date}"`, 'is not a real date')
  strings(tasks, Object.keys(tasks), 'dayTasks')

  const targets = list(plan.leetcodeTargets, 'leetcodeTargets').map((item, i) => {
    const at = `leetcodeTargets ${i + 1}`
    const target = object(item, at)
    dates(target, ['date'], at)
    whole(target, ['total'], at)
    return target
  })
  inOrder(targets, 'date', 'date', 'leetcodeTargets')

  const checkpoints = list(plan.checkpoints, 'checkpoints').map((item, i) => {
    const at = `checkpoints ${i + 1}`
    const checkpoint = object(item, at)
    dates(checkpoint, ['date'], at)
    stringList(checkpoint.items, `${at}: "items"`)
    return checkpoint
  })
  inOrder(checkpoints, 'date', 'date', 'checkpoints')

  timeline(plan.companyTimelineForAll, 'companyTimelineForAll')
  list(plan.companies, 'companies').forEach((item, i) => {
    const company = object(item, `companies ${i + 1}`)
    strings(company, ['name'], `companies ${i + 1}`)
    const at = `companies: ${company.name}`
    oneOf(company, 'tier', ['main', 'next', 'later'], at)
    strings(company, ['role', 'looksFor', 'screening', 'check', 'haveReady'], at)
    timeline(company.timeline, `${at}: timeline`)
  })
  return plan as unknown as Plan
}
