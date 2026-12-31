import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { localDate } from '../../shared/schedule'
import type { AppState } from '../../shared/types'
import { Companies } from './Companies'
import { useHelper } from './Helper'
import { Home } from './Home'
import { LeetCode } from './LeetCode'
import { errorText, isShortcut } from './lib'
import { Progress } from './Progress'

const TABS = [
  { id: 'home', label: 'Home', Screen: Home },
  { id: 'leetcode', label: 'LeetCode', Screen: LeetCode },
  { id: 'progress', label: 'Progress', Screen: Progress },
  { id: 'companies', label: 'Companies', Screen: Companies }
]

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [error, setError] = useState('')
  const [index, setIndex] = useState(0)
  const helper = useHelper()
  const [clock, setClock] = useState(Date.now)

  useEffect(() => {
    window.tracker.getState().then(setState, (e) => setError(errorText(e)))
    const timer = setInterval(() => setClock(Date.now()), 15_000)
    // Coming back from editing the key file.
    const refresh = () => void window.tracker.getState().then(setState, () => {})
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  // Braces matter: scrollTo returns a promise in current Chromium, which React would take for a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [index])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'a' || !isShortcut(e)) return
      e.preventDefault()
      flushSync(() => setIndex(1))
      document.getElementById('problem-name')?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { id, Screen } = TABS[index]
  const now = new Date(clock + (state?.clockOffsetMs ?? 0))

  return (
    <>
      <div className="titlebar" />
      <main key={id}>
        {error && <p role="alert">Your saved data could not be opened. {error}</p>}
        {state && <Screen state={state} now={now} today={localDate(now, state.plan.timeZone)} helper={helper} onState={setState} />}
      </main>
      <nav aria-label="Screens">
        <span className="nav-highlight" style={{ transform: `translateX(${index * 100}%)` }} />
        {TABS.map((tab, i) => (
          <button
            key={tab.id}
            data-testid={`nav-${tab.id}`}
            aria-current={i === index ? 'page' : undefined}
            aria-keyshortcuts={tab.id === 'leetcode' ? 'a' : undefined}
            title={tab.id === 'leetcode' ? 'Press A to add a problem' : undefined}
            onClick={() => setIndex(i)}
          >
            {tab.label}
          </button>
        ))}
      </nav>
    </>
  )
}
