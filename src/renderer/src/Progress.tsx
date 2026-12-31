import { leetcodeTotal } from '../../shared/schedule'
import { fmtDay, fmtShort, useAct, type ScreenProps } from './lib'
import { Videos } from './Videos'

export function Progress({ state, today, onState }: ScreenProps) {
  const { plan, problems, ticks } = state
  const { act, error } = useAct(onState)
  const total = leetcodeTotal(plan, problems)

  return (
    <>
      <h1>Progress</h1>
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
      <h2>LeetCode goals</h2>
      <table className="rows">
        <thead><tr><th>By</th><th>Goal</th><th>Solved so far: {total}</th></tr></thead>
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

      <Videos state={state} onState={onState} />
    </>
  )
}
