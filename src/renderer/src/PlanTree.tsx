import { useState } from 'react'
import type { ISODate, Plan } from '../../shared/types'
import { fmtRange, fmtShort } from './lib'

export function PlanTree({ plan, today }: { plan: Plan; today: ISODate }) {
  const current = plan.periods.find((p) => today <= p.end)?.start
  // Periods the user has flipped from their default (current open, others closed).
  const [flipped, setFlipped] = useState<ISODate[]>([])

  return (
    <section className="card">
      <h2>The plan</h2>
      <div className="tree" data-testid="plan-tree">
        <div className="node root">
          Study plan
          <small>{fmtRange(plan.start, plan.end)}</small>
        </div>
        <ul className="kids">
          {plan.periods.map((p) => {
            const isCurrent = p.start === current
            const open = isCurrent !== flipped.includes(p.start)
            const checkpoint = plan.checkpoints.find((c) => c.date >= p.start && c.date <= p.end)
            const branches = [
              ['Algorithms', p.algorithms],
              ['Tuesday', p.tuesday],
              ['Thursday AI', p.thursday],
              ['Saturday', p.saturday]
            ] as const
            return (
              <li key={p.start} className={isCurrent ? 'current' : ''}>
                <button
                  className="node period"
                  aria-expanded={open}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => setFlipped((f) => (f.includes(p.start) ? f.filter((s) => s !== p.start) : [...f, p.start]))}
                >
                  <small>{fmtRange(p.start, p.end)}</small>
                  {p.label}
                  {checkpoint && <small className="flag">Checkpoint {fmtShort(checkpoint.date)}</small>}
                </button>
                {open && (
                  <ul className="kids leaves">
                    {branches.map(([name, topics]) => (
                      <li key={name}>
                        <div className="leaf"><b>{name}</b>{topics.map((t) => <span key={t}>{t}</span>)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
