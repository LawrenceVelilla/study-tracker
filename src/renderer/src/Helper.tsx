import { useEffect, useRef, useState, type ReactNode } from 'react'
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
  const busy = chat?.status === 'thinking' || chat?.status === 'writing'

  function settle() {
    visi.idle()
    visi.feel(null)
  }

  async function ask(question: string) {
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

  return { visi, chat, busy, ask, close, onShown: () => { if (!voice) settle() } }
}

/** The face, its speech bubble and the question box. `children` is what it says before anyone asks anything. */
export function Helper({ helper, connected, onState, children }: {
  helper: HelperStore
  connected: boolean
  onState: (s: AppState) => void
  children: ReactNode
}) {
  const { visi, chat, busy, ask, close, onShown } = helper
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [changing, setChanging] = useState(false)

  return (
    <div className="helper">
      <div className="face"><Visi visi={visi} target={focused && !busy ? input : null} label="Your helper" /></div>
      <div className="bubble" data-testid="bubble">
        {chat ? <Reply key={chat.id} chat={chat} onShown={onShown} /> : <div className="lines">{children}</div>}
        {chat && !busy && <button className="quiet back" data-testid="helper-back" onClick={close}>Back to today</button>}
        {chat?.status === 'error' && !changing && <button className="quiet back" onClick={() => setChanging(true)}>Change key</button>}
      </div>
      {!connected || changing ? <Connect onState={onState} onDone={() => { setChanging(false); close() }} /> : <form className="ask" onSubmit={(e) => {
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
        <button type="submit" data-testid="helper-ask" disabled={busy}>Ask</button>
      </form>}
    </div>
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
      <button type="submit" data-testid="helper-connect" disabled={busy}>{busy ? 'Checking' : 'Connect'}</button>
      <p id="key-help" className="muted">Create one in Google AI Studio. It's stored encrypted on this Mac.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}

/** Text arrives in uneven bursts, so whole words are let out at a steady pace and each one fades in. */
function Reply({ chat, onShown }: { chat: Chat; onShown: () => void }) {
  const done = chat.status === 'done'
  const words = chat.text.match(/\s*\S+\s*/g) ?? []
  const ready = done ? words.length : Math.max(0, words.length - 1) // the last word may still be half there
  const [shown, setShown] = useState(ready)
  const waiting = shown < ready
  const latest = useRef(ready)
  latest.current = ready

  useEffect(() => {
    if (!waiting) {
      if (done) onShown()
      return
    }
    const timer = setInterval(() => setShown((n) => Math.min(latest.current, n + Math.ceil((latest.current - n) / 20))), 45)
    return () => clearInterval(timer)
  }, [waiting, done])

  if (chat.status === 'error') return <p role="alert">{chat.text}</p>
  return (
    <>
      <p className="sr" role="status">{done ? chat.text : 'Thinking'}</p>
      {shown === 0
        ? <div className="dots" data-testid="helper-dots" aria-hidden><i /><i /><i /></div>
        : <p className="reply" data-testid="helper-reply" aria-hidden>{words.slice(0, shown).map((w, i) => <span key={i}>{w}</span>)}</p>}
    </>
  )
}
