import { useRef, useState, type FormEvent } from 'react'
import { leetcodeTotal, nextTarget } from '../../shared/schedule'
import type { ProblemResult } from '../../shared/types'
import { fmtDay, fmtShort, useAct, type ScreenProps } from './lib'

const RESULTS: Record<ProblemResult, string> = { alone: 'Solved alone', help: 'Solved with help', missed: 'Missed' }

export function LeetCode({ state, today, onState }: ScreenProps) {
  const { plan, problems } = state
  const { act, error, busy } = useAct(onState)
  const recent = [...problems].sort((a, b) => b.id - a.id)
  const [name, setName] = useState('')
  const [topic, setTopic] = useState(recent[0]?.topic ?? '')
  const [result, setResult] = useState<ProblemResult>('alone')
  const [added, setAdded] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  const total = leetcodeTotal(plan, problems)
  const target = nextTarget(plan, today)
  const topics = [...new Set(plan.periods.flatMap((p) => p.algorithms))]

  async function add(e: FormEvent) {
    e.preventDefault()
    const p = { name: name.trim(), topic: topic.trim(), result }
    if (await act(() => window.tracker.addProblem(p))) {
      setAdded(`Added ${p.name}`)
      setName('')
      setResult('alone')
    } else setAdded('')
    nameRef.current?.focus()
  }

  async function remove(id: number) {
    setAdded('')
    if (await act(() => window.tracker.deleteProblem(id))) nameRef.current?.focus()
  }

  return (
    <>
      <h1>LeetCode</h1>
      <p className="time">
        {target ? `${total} of ${target.total} solved, target date ${fmtShort(target.date)}` : `${total} solved`}
      </p>

      <section className="card" aria-label="Add a problem">
      <form className="add-form" onSubmit={add}>
        <label>
          Name or number
          <input id="problem-name" ref={nameRef} data-testid="problem-name" value={name} maxLength={120} required autoFocus
            autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Topic
          <input data-testid="problem-topic" list="topics" value={topic} maxLength={60} required autoComplete="off"
            onFocus={(e) => e.target.select()} onChange={(e) => setTopic(e.target.value)} />
        </label>
        <datalist id="topics">{topics.map((t) => <option key={t} value={t} />)}</datalist>
        <fieldset className="segmented">
          <legend>Result</legend>
          {(Object.keys(RESULTS) as ProblemResult[]).map((r) => (
            <label key={r}>
              <input type="radio" name="result" value={r} checked={result === r} onChange={() => setResult(r)} />
              <span>{RESULTS[r]}</span>
            </label>
          ))}
        </fieldset>
        <button type="submit" className="primary" data-testid="problem-add" disabled={busy}>
          Add problem <kbd aria-hidden>↵</kbd>
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="muted status" role="status">{added}</p>
      </section>

      <section className="card">
      <h2>Recent problems</h2>
      {recent.length === 0 ? (
        <p className="muted">Problems you add show up here.</p>
      ) : (
        <table className="rows">
          <thead><tr><th>Problem</th><th>Topic</th><th>Result</th><th>Date</th><th><span className="sr">Delete</span></th></tr></thead>
          <tbody>
            {recent.slice(0, 20).map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.topic}</td>
                <td>{RESULTS[p.result]}</td>
                <td className="nowrap">{fmtDay(p.date)}</td>
                <td><button className="quiet" aria-label={`Delete ${p.name}`} disabled={busy} onClick={() => remove(p.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </section>
    </>
  )
}
