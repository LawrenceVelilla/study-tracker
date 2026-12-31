import type { ModelMessage } from 'ai'
import {
  addDays, blockOn, coreMinutes, isoWeekday, leetcodeTotal, localDate, mondayOf, nextCheckpoint, nextTarget, periodOn,
  taskOn, topicsOn, weekCore,
} from '../shared/schedule'
import type { AppState, Plan } from '../shared/types'
import { streamAnswer, type Keys } from './models'

const HISTORY = 10 // messages, so five questions and answers

const instructions = (plan: Plan) => `You are the helper inside Study Tracker, a small personal app for an internship study plan. You appear as a friendly face with a speech bubble.

Answer in one to three short sentences of plain text. No markdown, lists or emoji: the answer sits in a speech bubble and may be read aloud. Give the most useful thing first, and be specific about topics, times and dates.

Use only the plan and the current state below. If the answer isn't there, say so. You can read the plan but can't change anything, so point to the buttons on screen when something needs marking or adding.

Google Calendar isn't connected yet. When asked about the calendar, give the study blocks you know about and say briefly that you can't see other events.

Be calm and plain. Time off is fine: never use guilt, streaks or pressure, and never suggest extra hours to make up for missed ones. Optional time is a bonus.

The plan, as JSON. Weekday 1 is Monday, times are ${plan.timeZone}, and "estimate" marks a date that isn't confirmed:
${JSON.stringify({ ...plan, schedule: plan.schedule.map(({ seriesId: _, ...block }) => block) })}`

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** What the helper knows right now. Reasons for days off are private, so they are left out. */
export function describeNow(state: AppState, now: Date): string {
  const { plan, blocks, problems, ticks } = state
  const today = localDate(now, plan.timeZone)
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: plan.timeZone, dateStyle: 'full', timeStyle: 'short' }).format(now)

  const days = Array.from({ length: 15 }, (_, i) => addDays(today, i - 7)).map((date) => {
    const name = `${date} ${WEEKDAYS[isoWeekday(date) - 1]}${date === today ? ' (today)' : ''}`
    const block = blockOn(plan, date)
    if (!block) return `${name}: ${date < plan.start || date > plan.end ? 'outside the plan' : 'free day'}`
    const record = blocks.find((b) => b.date === date)
    const status = record && record.status !== 'planned' ? record.status : date < today ? 'not answered' : 'planned'
    const minutes = record?.minutesDone ? `, ${record.minutesDone} of ${coreMinutes(block)} min` : ''
    const details = [topicsOn(plan, date).join(', '), taskOn(plan, date)].filter(Boolean).join('; task: ')
    return `${name}: ${block.title}, ${block.coreStart}-${block.coreEnd} [${status}${minutes}]${details && ` ${details}`}`
  })

  const week = weekCore(plan, blocks, mondayOf(today))
  const target = nextTarget(plan, today)
  const checkpoint = nextCheckpoint(plan, today)
  const recent = [...problems].sort((a, b) => b.id - a.id).slice(0, 10)
  return [
    `Now: ${clock}`,
    `Period: ${periodOn(plan, today)?.label ?? `none, the plan runs ${plan.start} to ${plan.end}`}`,
    `Core minutes this week: ${week.done} of ${week.planned}`,
    `LeetCode solved: ${leetcodeTotal(plan, problems)}${target ? `, target ${target.total} by ${target.date}` : ''}`,
    `Recent problems: ${recent.map((p) => `${p.name} (${p.topic}, ${p.result}, ${p.date})`).join('; ') || 'none'}`,
    checkpoint && `Next checkpoint ${checkpoint.date}: ${checkpoint.items
      .map((item, i) => `${ticks.includes(`${checkpoint.date}:${i}`) ? '[done]' : '[open]'} ${item}`).join('; ')}`,
    'Days:', ...days,
  ].filter(Boolean).join('\n')
}

/** Keeps the conversation until the app closes, whichever models answer. */
export function createAgent(readKeys: () => Keys) {
  const history: ModelMessage[] = []

  return async function ask(question: unknown, model: unknown, state: AppState, now: Date, onText: (text: string) => void): Promise<void> {
    if (typeof question !== 'string' || !question.trim() || question.length > 1000) {
      throw new Error('Ask a question of up to 1,000 characters.')
    }
    const user: ModelMessage = { role: 'user', content: question.trim() }
    const system = `${instructions(state.plan)}\n\nThe current state:\n${describeNow(state, now)}`
    const text = await streamAnswer(model, readKeys(), system, [...history.slice(-HISTORY), user], onText)
    history.push(user, { role: 'assistant', content: text })
  }
}
