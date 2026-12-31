import { useEffect, useRef, useState } from 'react'
import {
  addDays, blockOn, coreMinutes, leetcodeTotal, mondayOf, nextCheckpoint, nextTarget, nowView, taskOn, topicsOn,
  weekCore, zonedToUtc
} from '../../shared/schedule'
import type { BlockRecord, BlockStatus, ISODate, Plan, ScheduleBlock } from '../../shared/types'
import { Grid } from './Grid'
import { Helper } from './Helper'
import { fmtClock, fmtDay, fmtHours, fmtMinutes, fmtShort, isShortcut, minutesBetween, useAct, type ScreenProps } from './lib'
import { PlanTree } from './PlanTree'

const isAnswered = (r?: BlockRecord) => !!r && r.status !== 'planned' && r.status !== 'started'

function answerText(r: BlockRecord): string {
  if (r.status === 'partial') return `partly done, ${r.minutesDone} min`
  if (r.status === 'off') return r.reason ? `day off (${r.reason})` : 'day off'
  return r.status === 'done' ? 'done' : 'missed'
}

/** What the helper opens with. It leaves out anything that changes by the minute, so the text stays still. */
function agenda(plan: Plan, blocks: BlockRecord[], now: Date, today: ISODate): string {
  const view = nowView(plan, blocks, now)
  const block = blockOn(plan, today)
  const lines = ["Hey Lawrence, welcome back. Here is today's agenda."]
  if (block && view.kind !== 'finished' && view.date === today) {
    lines.push(`${block.title}, ${fmtClock(block.coreStart)} to ${fmtClock(block.coreEnd)}.`)
    const topics = topicsOn(plan, today)
    const task = taskOn(plan, today)
    if (topics.length) lines.push(`Topics: ${topics.join(', ')}.`)
    if (task) lines.push(`Task: ${task}.`)
    return lines.join('\n')
  }
  const record = blocks.find((b) => b.date === today)
  lines.push(!block ? 'Nothing is scheduled today.'
    : isAnswered(record) ? `Today is marked ${answerText(record!)}.`
    : `${block.title} ended at ${fmtClock(block.coreEnd)}. How did it go?`)
  lines.push(view.kind === 'finished' ? 'That was the last block of the plan.'
    : `Next up: ${fmtDay(view.date)} at ${fmtClock(view.block.coreStart)}, ${view.block.title}.`)
  return lines.join('\n')
}

export function Home(props: ScreenProps) {
  const { state, now, today, helper, onState } = props
  const { plan, blocks, problems } = state
  const { act, error, busy } = useAct(onState)
  const [form, setForm] = useState<'' | 'partly' | 'off'>('')

  const view = nowView(plan, blocks, now)
  const record = (date: ISODate) => blocks.find((b) => b.date === date)
  const isToday = view.kind !== 'finished' && view.date === today
  const current = view.kind === 'current'
  const started = current && view.status === 'started'

  async function set(date: ISODate, status: BlockStatus, opts?: { minutesDone?: number; reason?: string }) {
    if (await act(() => window.tracker.setBlock(date, status, opts))) setForm('')
  }

  // S and D press the visible buttons, so they can never do anything the screen does not show.
  const startRef = useRef<HTMLButtonElement>(null)
  const doneRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!isShortcut(e)) return
      if (e.key.toLowerCase() === 's') startRef.current?.click()
      if (e.key.toLowerCase() === 'd') doneRef.current?.click()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const open: { date: ISODate; block: ScheduleBlock }[] = []
  for (let i = 0; i <= 7; i++) {
    const date = addDays(today, -i)
    const block = blockOn(plan, date)
    if (block && !isAnswered(record(date)) && zonedToUtc(date, block.coreEnd, plan.timeZone) <= now) open.push({ date, block })
  }

  const todayRecord = record(today)
  const week = weekCore(plan, blocks, mondayOf(today))
  const total = leetcodeTotal(plan, problems)
  const target = nextTarget(plan, today)
  const checkpoint = nextCheckpoint(plan, today)

  return (
    <>
      <Helper helper={helper} agenda={agenda(plan, blocks, now, today)} connected={state.helperConnected} onState={onState} />
      <Grid {...props} />

      <section className="card now" aria-label="Today">
        {view.kind === 'finished' && <h1 data-testid="now-title">The plan is finished</h1>}

        {view.kind !== 'finished' && isToday && (
          <>
            <p className="muted">
              {fmtDay(view.date)}, {fmtClock(view.block.coreStart)} – {fmtClock(view.block.coreEnd)}
              {view.block.breakMinutes > 0 && `, with a ${view.block.breakMinutes} min break`}
            </p>
            <h1 data-testid="now-title">{view.block.title}</h1>
            <p className="time">
              {view.kind === 'current'
                ? `${fmtMinutes(minutesBetween(now, view.endsAt))} left`
                : `Starts in ${fmtMinutes(minutesBetween(now, view.startsAt))}`}
            </p>
            <BlockDetails state={state} date={view.date} />
          </>
        )}

        {view.kind === 'next' && !isToday && (
          <>
            <h1 data-testid="now-title">You're free</h1>
            <p className="time">
              Next: {fmtDay(view.date)} at {fmtClock(view.block.coreStart)}
            </p>
            <p>{view.block.title}</p>
            <BlockDetails state={state} date={view.date} />
          </>
        )}

        {view.kind !== 'finished' && isToday && (
          <>
            <div className="actions">
              {current && !started && (
                <button ref={startRef} className="primary" data-testid="btn-start" aria-keyshortcuts="s" disabled={busy}
                  onClick={() => set(view.date, 'started')}>
                  Start <kbd aria-hidden>S</kbd>
                </button>
              )}
              {current && (
                <>
                  <button ref={doneRef} className={started ? 'primary' : ''} data-testid="btn-done" aria-keyshortcuts="d"
                    disabled={busy} onClick={() => set(view.date, 'done')}>
                    Done <kbd aria-hidden>D</kbd>
                  </button>
                  <button data-testid="btn-partly" aria-expanded={form === 'partly'} disabled={busy}
                    onClick={() => setForm(form === 'partly' ? '' : 'partly')}>
                    Partly done
                  </button>
                </>
              )}
              <button data-testid="btn-off" aria-expanded={form === 'off'} disabled={busy}
                onClick={() => setForm(form === 'off' ? '' : 'off')}>
                Take today off
              </button>
            </div>
            {form === 'partly' && current && (
              <MinutesForm max={coreMinutes(view.block) - 1} onCancel={() => setForm('')}
                onSave={(minutesDone) => set(view.date, 'partial', { minutesDone })} />
            )}
            {form === 'off' && (
              <form className="inline-form" onSubmit={(e) => {
                e.preventDefault()
                const reason = String(new FormData(e.currentTarget).get('reason')).trim()
                set(view.date, 'off', reason ? { reason } : undefined)
              }}>
                <label htmlFor="off-reason">Reason (optional)</label>
                <input id="off-reason" name="reason" maxLength={80} autoFocus autoComplete="off" />
                <button type="submit">Save day off</button>
                <button type="button" className="quiet" onClick={() => setForm('')}>Cancel</button>
              </form>
            )}
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {(isAnswered(todayRecord) || open.length > 0) && (
        <ul className="card quiet-lines" aria-label="Recent blocks">
          {todayRecord && isAnswered(todayRecord) && (
            <li>
              <span>Today: {answerText(todayRecord)}</span>
              <button className="quiet" disabled={busy} onClick={() => set(today, 'planned')}>Change</button>
            </li>
          )}
          {open.length > 0 && <li><h2>How did these go?</h2></li>}
          {open.map(({ date, block }) => (
            <OpenBlock key={date} date={date} block={block} busy={busy} set={set} />
          ))}
        </ul>
      )}

      <dl className="stats">
        <div className="card">
          <dt>Core hours this week</dt>
          <dd><b>{fmtHours(week.done)}</b> {week.planned ? `of ${fmtHours(week.planned)}` : today < plan.start ? `starts ${fmtDay(plan.start)}` : 'none planned'}</dd>
        </div>
        <div className="card">
          <dt>LeetCode problems</dt>
          <dd><b>{total}</b> {target && `of ${target.total} by ${fmtShort(target.date)}`}</dd>
        </div>
        {checkpoint && (
          <div className="card">
            <dt>Next checkpoint</dt>
            <dd><b>{fmtShort(checkpoint.date)}</b> {checkpoint.daysLeft === 0 ? 'today' : `${checkpoint.daysLeft} ${checkpoint.daysLeft === 1 ? 'day' : 'days'} left`}</dd>
          </div>
        )}
      </dl>

      <PlanTree plan={plan} today={today} />
    </>
  )
}

function BlockDetails({ state, date }: { state: ScreenProps['state']; date: ISODate }) {
  const topics = topicsOn(state.plan, date)
  const task = taskOn(state.plan, date)
  return (
    <>
      {topics.length > 0 && (
        <ul className="topics" aria-label="Topics">
          {topics.map((t) => <li key={t}>{t}</li>)}
        </ul>
      )}
      {task && <p className="task"><b>Task:</b> {task}</p>}
    </>
  )
}

interface OpenBlockProps {
  date: ISODate
  block: ScheduleBlock
  busy: boolean
  set: (date: ISODate, status: BlockStatus, opts?: { minutesDone?: number }) => void
}
function OpenBlock({ date, block, busy, set }: OpenBlockProps) {
  const [partly, setPartly] = useState(false)
  const day = fmtDay(date)
  return (
    <li>
      <span>{day}: {block.title}</span>
      {partly ? (
        <MinutesForm max={coreMinutes(block) - 1} onCancel={() => setPartly(false)}
          onSave={(minutesDone) => set(date, 'partial', { minutesDone })} />
      ) : (
        <span className="choices">
          <button className="quiet" disabled={busy} aria-label={`Done, ${day}`} onClick={() => set(date, 'done')}>Done</button>
          <button className="quiet" disabled={busy} aria-label={`Partly, ${day}`} onClick={() => setPartly(true)}>Partly</button>
          <button className="quiet" disabled={busy} aria-label={`Missed, ${day}`} onClick={() => set(date, 'missed')}>Missed</button>
        </span>
      )}
    </li>
  )
}

function MinutesForm({ max, onSave, onCancel }: { max: number; onSave: (m: number) => void; onCancel: () => void }) {
  return (
    <form className="inline-form" onSubmit={(e) => {
      e.preventDefault()
      onSave(Number(new FormData(e.currentTarget).get('minutes')))
    }}>
      <label>
        Minutes done, 1 to {max}{' '}
        <input name="minutes" type="number" min={1} max={max} step={1} required autoFocus />
      </label>
      <button type="submit">Save</button>
      <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
    </form>
  )
}
