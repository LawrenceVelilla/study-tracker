import type { Company, ISODate, TimelineRow } from '../../shared/types'
import { fmtRange, fmtShort, type ScreenProps } from './lib'

const TIERS = [['main', 'Main targets'], ['next', 'Next'], ['later', 'Later']] as const

export function Companies({ state, today }: ScreenProps) {
  const { companies, companyTimelineForAll } = state.plan
  return (
    <>
      <h1>Companies</h1>
      <p className="muted">
        Dates tagged <span className="tag">Estimate</span> are estimated from the 2026 season moved forward a year. Confirm them on the posting.
      </p>
      {TIERS.map(([tier, title]) => (
        <section key={tier}>
          <h2>{title}</h2>
          {companies.filter((c) => c.tier === tier).map((c) => (
            <CompanyDetails key={c.name} company={c} shared={companyTimelineForAll} today={today} />
          ))}
        </section>
      ))}
    </>
  )
}

function when({ start, end }: TimelineRow): string {
  if (!start) return 'Not known yet'
  const last = end ?? start
  const text = end ? fmtRange(start, end) : fmtShort(start)
  return last < '2028' ? text : `${text}, ${last.slice(0, 4)}`
}

function CompanyDetails({ company: c, shared, today }: { company: Company; shared: TimelineRow[]; today: ISODate }) {
  const facts = [
    ['What they look for', c.looksFor],
    ['How they screen', c.screening],
    ['Check first', c.check],
    ['Have ready', c.haveReady]
  ].filter(([, text]) => text)
  const rows = [...shared, ...c.timeline].sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999'))
  const next = rows.find((r) => r.start && r.start >= today)

  return (
    <details className="card company" data-testid={`company-${c.name}`} open={c.tier === 'main'}>
      <summary><h3>{c.name}</h3><span>{c.role}</span></summary>
      <div className="company-body">
        <dl>
          {facts.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
        </dl>
        <table className="rows">
          <thead><tr><th>When</th><th>What</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.start}${r.what}`} className={r === next ? 'next' : ''}>
                <td className="nowrap">{when(r)}</td>
                <td>
                  {r.what}
                  {r.estimate && <> <span className="tag">Estimate</span></>}
                  {r === next && <> <span className="next-label">Up next</span></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
