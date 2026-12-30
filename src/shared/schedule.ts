import type { BlockRecord, BlockStatus, BlockType, ISODate, Period, Plan, Problem, ScheduleBlock } from './types'

export type NowView =
  | { kind: 'current'; date: ISODate; block: ScheduleBlock; endsAt: Date; status: BlockStatus }
  | { kind: 'next'; date: ISODate; block: ScheduleBlock; startsAt: Date }
  | { kind: 'finished' }
export type GridCell = {
  date: ISODate
  level: 0 | 1 | 2 | 3
  mark: 'none' | 'off' | 'future' | 'free'
  label: string
}

const DAY = 86_400_000
const utc = (date: ISODate) => Date.parse(`${date}T00:00:00Z`)
const iso = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10)

/** The wall clock in timeZone at an instant, written as if it were UTC. */
function wallClock(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(ms)
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'))
}

/** A time that happens twice gives the first one; a skipped time moves forward by the size of the gap. */
export function zonedToUtc(date: ISODate, time: string, timeZone: string): Date {
  const wall = Date.parse(`${date}T${time}:00Z`)
  const offsetNear = (ms: number) => wallClock(ms, timeZone) - ms
  const before = wall - offsetNear(wall - DAY)
  const after = wall - offsetNear(wall + DAY)
  return new Date(wallClock(before, timeZone) !== wall && wallClock(after, timeZone) === wall ? after : before)
}

export const localDate = (now: Date, timeZone: string): ISODate => iso(wallClock(now.getTime(), timeZone))
export const addDays = (date: ISODate, n: number): ISODate => iso(utc(date) + n * DAY)
export const isoWeekday = (date: ISODate): number => new Date(utc(date)).getUTCDay() || 7
export const mondayOf = (date: ISODate): ISODate => addDays(date, 1 - isoWeekday(date))

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const coreMinutes = (b: ScheduleBlock): number => minutes(b.coreEnd) - minutes(b.coreStart) - b.breakMinutes

export function blockOn(plan: Plan, date: ISODate): ScheduleBlock | null {
  if (date < plan.start || date > plan.end) return null
  return plan.schedule.find((b) => b.day === isoWeekday(date)) ?? null
}

export const periodOn = (plan: Plan, date: ISODate): Period | null =>
  plan.periods.find((p) => p.start <= date && date <= p.end) ?? null

const TOPICS = { leetcode: 'algorithms', java_sql: 'tuesday', redo_ai: 'thursday', project: 'saturday' } as const

export function topicsOn(plan: Plan, date: ISODate): string[] {
  const block = blockOn(plan, date)
  const period = periodOn(plan, date)
  return !block || !period || block.type === 'review' ? [] : period[TOPICS[block.type]]
}

export const taskOn = (plan: Plan, date: ISODate): string | null => plan.dayTasks[date] ?? null

const byDate = (blocks: BlockRecord[]) => new Map(blocks.map((b) => [b.date, b]))

export function nowView(plan: Plan, blocks: BlockRecord[], now: Date): NowView {
  const records = byDate(blocks)
  const today = localDate(now, plan.timeZone)
  for (let date = today > plan.start ? today : plan.start; date <= plan.end; date = addDays(date, 1)) {
    const block = blockOn(plan, date)
    const status = records.get(date)?.status ?? 'planned'
    if (!block || (status !== 'planned' && status !== 'started')) continue
    const startsAt = zonedToUtc(date, block.coreStart, plan.timeZone)
    if (now < startsAt) return { kind: 'next', date, block, startsAt }
    const endsAt = zonedToUtc(date, block.coreEnd, plan.timeZone)
    if (now < endsAt) return { kind: 'current', date, block, endsAt, status }
  }
  return { kind: 'finished' }
}

const weekFrom = (monday: ISODate) => [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(monday, n))

export function weekCore(plan: Plan, blocks: BlockRecord[], monday: ISODate): { done: number; planned: number } {
  const records = byDate(blocks)
  let done = 0
  let planned = 0
  for (const date of weekFrom(monday)) {
    const block = blockOn(plan, date)
    if (!block) continue
    planned += coreMinutes(block)
    done += records.get(date)?.minutesDone ?? 0
  }
  return { done, planned }
}

export const leetcodeTotal = (plan: Plan, problems: Problem[]): number =>
  plan.leetcodeStartingTotal + problems.filter((p) => p.result !== 'missed').length

export const nextTarget = (plan: Plan, date: ISODate): { date: ISODate; total: number } | null =>
  plan.leetcodeTargets.find((t) => t.date >= date) ?? null

export function nextCheckpoint(plan: Plan, date: ISODate): { date: ISODate; items: string[]; daysLeft: number } | null {
  const next = plan.checkpoints.find((c) => c.date >= date)
  return next ? { ...next, daysLeft: (utc(next.date) - utc(date)) / DAY } : null
}

const dayLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })

function grid(
  plan: Plan,
  today: ISODate,
  cell: (date: ISODate) => { level: GridCell['level']; off?: boolean; text: string },
): GridCell[][] {
  const weeks: GridCell[][] = []
  for (let monday = mondayOf(plan.start); monday <= plan.end; monday = addDays(monday, 7)) {
    weeks.push(
      weekFrom(monday).map((date) => {
        const { level, off, text } = cell(date)
        const free = !plan.schedule.some((b) => b.day === isoWeekday(date))
        const mark = level > 0 ? 'none' : off ? 'off' : free ? 'free' : date > today ? 'future' : 'none'
        const day = dayLabel.format(utc(date)).replace(',', '')
        return { date, level, mark, label: `${day}: ${mark === 'free' ? 'free day' : text}` }
      }),
    )
  }
  return weeks
}

const TYPE_NAMES: Record<BlockType, string> = {
  leetcode: 'LeetCode', java_sql: 'Java and SQL', redo_ai: 'Redo and AI', project: 'Projects', review: 'Review',
}

export function activityGrid(plan: Plan, blocks: BlockRecord[], today: ISODate): GridCell[][] {
  const records = byDate(blocks)
  return grid(plan, today, (date) => {
    const block = blockOn(plan, date)
    if (!block) return { level: 0, text: 'outside the plan' }
    const record = records.get(date)
    const done = record?.minutesDone ?? 0
    const core = coreMinutes(block)
    const off = record?.status === 'off'
    return {
      level: done <= 0 ? 0 : done >= core ? 3 : done * 2 >= core ? 2 : 1,
      off,
      text: `${TYPE_NAMES[block.type]}, ${off ? 'day off' : `${done} of ${core} min`}`,
    }
  })
}

export function leetcodeGrid(plan: Plan, problems: Problem[], today: ISODate): GridCell[][] {
  const counts = new Map<ISODate, number>()
  for (const p of problems) counts.set(p.date, (counts.get(p.date) ?? 0) + 1)
  return grid(plan, today, (date) => {
    const n = counts.get(date) ?? 0
    return { level: Math.min(n, 3) as GridCell['level'], text: `${n} problem${n === 1 ? '' : 's'}` }
  })
}
