import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createVisi, Visi } from 'visi-react'
import type { AppState } from '../../shared/types'
import { errorText, useAct } from './lib'
import { voice } from './voice'

interface Chat { id: number; text: string; status: 'thinking' | 'writing' | 'done' | 'error' }
export type HelperStore = ReturnType<typeof useHelper>

/** The app's own colours, crown to base, for the four feelings it shows. */
const colours = {
  feelings: {
    warm: ['#d8447f', '#f0a3b8', '#c9cf9d', '#7d8a4e'],
    curious: ['#e58aa9', '#f6cdd6', '#dfe4b8', '#98a46d'],
    unsure: ['#b9a7a0', '#dcd3bf', '#a9b184', '#7d8a4e'],
    neutral: ['#d8447f', '#f0a3b8', '#c9cf9d', '#7d8a4e'],
  },
}

/** Lives in App, so an answer survives switching screens. */
export function useHelper() {
  const [visi] = useState(() => createVisi({ figure: 'sprout', restingMood: 'warm', colours }))
  const [chat, setChat] = useState<Chat | null>(null)
  const greeted = useRef(false) // the welcome is typed once, not on every visit to Home
  const busy = chat?.status === 'thinking' || chat?.status === 'writing'

  function settle() {
    visi.idle()
    visi.feel(null)
  }

  async function ask(question: string) {
    greeted.current = true
    voice?.stop()
    setChat((c) => ({ id: (c?.id ?? 0) + 1, text: '', status: 'thinking' }))
    visi.feel('curious')
    visi.think()
    let text = ''
    try {
      await window.tracker.ask(question, (piece) => {
        text += piece
        setChat((c) => c && { ...c, text, status: 'writing' })
        visi.feel('warm')
        visi.speak()
      })
      setChat((c) => c && { ...c, status: 'done' })
      if (voice) {
        await voice.say(text, (level) => visi.voice(level))
        settle()
      }
    } catch (e) {
      setChat((c) => c && { ...c, text: errorText(e), status: 'error' })
      visi.idle()
      visi.feel('unsure', { hold: 4 })
    }
  }

  function close() {
    voice?.stop()
    setChat(null)
    settle()
  }

  return { visi, chat, busy, greeted, ask, close, onShown: () => { if (!voice) settle() } }
}

/** The face, its speech bubble and the question box. It opens with `agenda`. */
export function Helper({ helper, agenda, connected, onState }: {
  helper: HelperStore
  agenda: string
  connected: boolean
  onState: (s: AppState) => void
}) {
  const { visi, chat, busy, greeted, ask, close, onShown } = helper
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [changing, setChanging] = useState(false)

  return (
    <section className="helper" aria-label="Your helper">
      <div className="face"><Visi visi={visi} target={focused && !busy ? input : null} label="Your helper" /></div>
      <div className="talk">
        <Bubble>
          {!chat && <Typed key="agenda" id="helper-agenda" text={agenda} done instant={greeted.current} onShown={() => { greeted.current = true }} />}
          {chat?.status === 'error' && <p role="alert">{chat.text}</p>}
          {chat && chat.status !== 'error' && (chat.text
            ? <Typed key={chat.id} id="helper-reply" text={chat.text} done={chat.status === 'done'} instant={chat.status === 'done'} onShown={onShown} />
            : <div className="dots" data-testid="helper-dots" role="status" aria-label="Thinking"><i /><i /><i /></div>)}
          {chat && !busy && <button className="quiet back" data-testid="helper-back" onClick={close}>Back to agenda</button>}
          {chat?.status === 'error' && !changing && <button className="quiet back" onClick={() => setChanging(true)}>Change key</button>}
        </Bubble>
        {!connected || changing ? <Connect onState={onState} onDone={() => { setChanging(false); close() }} /> : (
          <form className="ask" onSubmit={(e) => {
            e.preventDefault()
            const question = input.current!.value.trim()
            if (!question || busy) return
            input.current!.value = ''
            void ask(question)
          }}>
            <input ref={input} data-testid="helper-input" aria-label="Ask your helper" placeholder="What should I focus on today?"
              maxLength={1000} autoComplete="off"
              onFocus={() => { setFocused(true); if (!busy) visi.listen() }}
              onBlur={() => { setFocused(false); if (visi.state.activity === 'listening') visi.idle() }} />
            <button type="submit" data-testid="helper-ask" aria-label="Ask" title="Ask" disabled={busy}>↵</button>
          </form>
        )}
      </div>
    </section>
  )
}

/** Grows with its text: the width follows the words, and each new line eases the height open. */
function Bubble({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number>()
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => setHeight(content.current!.offsetHeight))
    observer.observe(content.current!)
    return () => observer.disconnect()
  }, [])
  return (
    <div className="bubble" data-testid="bubble">
      <div className="grow" style={{ height }}><div ref={content}>{children}</div></div>
    </div>
  )
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Types text out one character at a time, faster when a lot is waiting. Screen readers get it whole, once.
 * `instant` is read on the first render only: true shows what is already there.
 */
function Typed({ id, text, done, instant, onShown }: { id: string; text: string; done: boolean; instant: boolean; onShown: () => void }) {
  const [skip] = useState(() => instant || still())
  const [shown, setShown] = useState(0)
  const latest = useRef(text.length)
  latest.current = text.length
  const typing = !skip && shown < text.length

  useEffect(() => {
    if (!typing) {
      if (done) onShown()
      return
    }
    const timer = setInterval(() => setShown((n) => Math.min(latest.current, n + Math.ceil((latest.current - n) / 90))), 18)
    return () => clearInterval(timer)
  }, [typing, done])

  return (
    <>
      <p className="sr" role="status">{done ? text : ''}</p>
      <p className="typed" data-testid={id} data-typing={typing || !done} aria-hidden>{skip ? text : text.slice(0, shown)}</p>
    </>
  )
}

function Connect({ onState, onDone }: { onState: (s: AppState) => void; onDone: () => void }) {
  const { act, error, busy } = useAct(onState)
  return (
    <form className="ask" onSubmit={async (e) => {
      e.preventDefault()
      const key = String(new FormData(e.currentTarget).get('key'))
      if (await act(() => window.tracker.connectHelper(key))) onDone()
    }}>
      <input name="key" type="password" data-testid="helper-key" aria-label="Gemini API key" aria-describedby="key-help"
        placeholder="Paste a Gemini API key to ask questions" required autoComplete="off" />
      <button type="submit" data-testid="helper-connect" aria-label={busy ? 'Checking the key' : 'Connect'} title="Connect" disabled={busy}>{busy ? '…' : '↵'}</button>
      <p id="key-help" className="muted">Create one in Google AI Studio. It's stored encrypted on this Mac.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
