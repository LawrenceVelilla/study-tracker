import { useState, type KeyboardEvent } from 'react'
import { activityGrid, leetcodeGrid, leetcodeTotal, weekCore } from '../../shared/schedule'
import { fmtDay, fmtHours, fmtShort, useAct, type ScreenProps } from './lib'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function Progress(props: ScreenProps) {
  const { state, today, onState } = props
  const { plan, problems, ticks } = state
  const { act, error } = useAct(onState)
  const total = leetcodeTotal(plan, problems)

  return (
    <>
      <h1>Progress</h1>
      <Grid {...props} />

      <h2>Checkpoints</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="checkpoints">
        {plan.checkpoints.map((c) => (
          <section key={c.date} className="card" aria-label={`Checkpoint ${fmtDay(c.date)}`}>
            <h3>{fmtDay(c.date)}</h3>
            {c.items.map((item, i) => {
              const id = `${c.date}:${i}`
              return (
                <label key={id}>
                  <input type="checkbox" checked={ticks.includes(id)}
                    onChange={(e) => { const on = e.target.checked; act(() => window.tracker.setTick(id, on)) }} />
                  {item}
                </label>
              )
            })}
          </section>
        ))}
      </div>

      <section className="card targets">
      <h2>LeetCode targets</h2>
      <table className="rows">
        <thead><tr><th>By</th><th>Target</th><th>Solved so far: {total}</th></tr></thead>
        <tbody>
          {plan.leetcodeTargets.map((t) => (
            <tr key={t.date} className={t.date < today ? 'past' : ''}>
              <td>{fmtShort(t.date)}</td>
              <td>{t.total}</td>
              <td>{total >= t.total ? 'Reached' : `${t.total - total} to go`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </section>
    </>
  )
}

function Grid({ state, today }: ScreenProps) {
  const { plan, blocks, problems } = state
  const [mode, setMode] = useState<'activity' | 'leetcode'>('activity')
  const weeks = mode === 'activity' ? activityGrid(plan, blocks, today) : leetcodeGrid(plan, problems, today)

  // Roving tab stop: starts on today, or the nearest end of the plan.
  const [pos, setPos] = useState(() => {
    const w = weeks.findIndex((week) => week.some((c) => c.date === today))
    if (w >= 0) return { w, d: weeks[w].findIndex((c) => c.date === today) }
    return today < plan.start ? { w: 0, d: 0 } : { w: weeks.length - 1, d: 6 }
  })
  const [active, setActive] = useState<{ w: number; d: number } | null>(null)

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    let { w, d } = pos
    if (e.key === 'ArrowLeft') w--
    else if (e.key === 'ArrowRight') w++
    else if (e.key === 'ArrowUp') d--
    else if (e.key === 'ArrowDown') d++
    else if (e.key === 'Home') w = 0
    else if (e.key === 'End') w = weeks.length - 1
    else return
    e.preventDefault()
    if (!weeks[w]?.[d]) return
    e.currentTarget.querySelector<HTMLElement>(`[data-testid="cell-${weeks[w][d].date}"]`)?.focus()
  }

  const cell = active && weeks[active.w][active.d]
  const core = active && weekCore(plan, blocks, weeks[active.w][0].date)

  return (
    <section className="card grid-card" aria-label="Days">
      <div className="grid-head">
        <div className="segmented" role="group" aria-label="Show">
          <button data-testid="toggle-activity" aria-pressed={mode === 'activity'} onClick={() => setMode('activity')}>Activity</button>
          <button data-testid="toggle-leetcode" aria-pressed={mode === 'leetcode'} onClick={() => setMode('leetcode')}>LeetCode</button>
        </div>
        <p className="readout">
          {cell && core ? (
            <>{cell.label}<br /><span className="muted">Week of {fmtShort(weeks[active.w][0].date)}: {fmtHours(core.done)} of {fmtHours(core.planned)} core hours</span></>
          ) : (
            <span className="muted">Point at a day, or use the arrow keys, for details.</span>
          )}
        </p>
      </div>

      <div className="grid" data-testid="grid" role="grid" aria-label={mode === 'activity' ? 'Core time by day' : 'LeetCode problems by day'}
        onKeyDown={onKeyDown} onMouseLeave={() => setActive(null)} onBlur={() => setActive(null)}>
        {weeks.map((week, w) => {
          const month = week[0].date.slice(5, 7)
          return (w === 0 || weeks[w - 1][0].date.slice(5, 7) !== month) && (
            <span key={month} className="month" aria-hidden style={{ gridColumn: `${w + 2} / span 3` }}>{fmtShort(week[0].date).slice(0, 3)}</span>
          )
        })}
        {active && <span className="weekband" aria-hidden style={{ gridColumn: active.w + 2 }} />}
        {DAYS.map((day, d) => (
          <div key={day} role="row">
            <span role="rowheader" className="day" style={{ gridRow: d + 2 }}>{day}</span>
            {weeks.map((week, w) => {
              const c = week[d]
              return (
                <span key={c.date} role="gridcell" aria-label={c.label} data-testid={`cell-${c.date}`} data-level={c.level} data-mark={c.mark}
                  className={c.date === today ? 'cell today' : 'cell'} style={{ gridRow: d + 2, gridColumn: w + 2 }}
                  tabIndex={pos.w === w && pos.d === d ? 0 : -1}
                  onMouseEnter={() => setActive({ w, d })}
                  onFocus={() => { setPos({ w, d }); setActive({ w, d }) }} />
              )
            })}
          </div>
        ))}
      </div>

      <ul className="legend" aria-label="Legend">
        {(mode === 'activity' ? ['Nothing logged', 'Under half', 'Half or more', 'All core time'] : ['Nothing logged', '1 problem', '2 problems', '3 or more']).map((text, level) => (
          <li key={text}><span className="cell" data-level={level} data-mark="none" />{text}</li>
        ))}
        {mode === 'activity' && <li><span className="cell" data-level="0" data-mark="off" />Day off</li>}
        <li><span className="cell" data-level="0" data-mark="future" />Ahead</li>
      </ul>
    </section>
  )
}
