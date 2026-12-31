import { safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

const MODEL = 'gemini-3.5-flash-lite'
const BASE = process.env.STUDY_TRACKER_GEMINI_URL ?? 'https://generativelanguage.googleapis.com' // tests use a local server

export interface Turn { role: 'user' | 'model'; parts: { text: string }[] }
interface Chunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
}

async function request(path: string, key: string, body?: unknown): Promise<Response> {
  let response: Response
  try {
    // The key goes in a header, never the address, so it can't end up in a log or an error message.
    response = await fetch(`${BASE}/v1beta/models/${MODEL}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    })
  } catch {
    throw new Error("I can't reach Gemini. Check your internet connection.")
  }
  if (response.ok) return response
  const { status } = response
  const { error } = await response.json().catch(() => ({})) as { error?: { message?: string; details?: { reason?: string }[] } }
  // Google answers 400, not 401, for a key that doesn't exist.
  if (status === 401 || status === 403 || error?.details?.some((d) => d.reason === 'API_KEY_INVALID')) {
    throw new Error("Gemini didn't accept the key. A new key can take a minute to start working.")
  }
  if (status === 402) throw new Error('The Gemini credit has run out. Top it up in Google AI Studio.')
  if (status === 429) throw new Error('Gemini has reached its limit for now. Try again in a minute.')
  throw new Error(`Gemini could not answer: ${error?.message ?? `error ${status}`}`)
}

/** Streams one answer and returns all of it. */
export async function streamAnswer(key: string, system: string, contents: Turn[], onText: (text: string) => void): Promise<string> {
  const response = await request(':streamGenerateContent?alt=sse', key, {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { maxOutputTokens: 2000 },
  })
  let answer = ''
  let finish = ''
  let buffer = ''
  const decoder = new TextDecoder()
  try {
    for await (const bytes of response.body!) {
      buffer += decoder.decode(bytes, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const chunk = JSON.parse(line.slice(5)) as Chunk
        const candidate = chunk.candidates?.[0]
        finish = candidate?.finishReason ?? chunk.promptFeedback?.blockReason ?? finish
        const text = candidate?.content?.parts?.map((p) => (p.thought ? '' : p.text ?? '')).join('')
        if (text) { answer += text; onText(text) }
      }
    }
  } catch {
    throw new Error('The answer was cut off. Try asking again.')
  }
  if (!finish) throw new Error('The answer was cut off. Try asking again.')
  if (!answer.trim() || (finish !== 'STOP' && finish !== 'MAX_TOKENS')) {
    throw new Error("I couldn't answer that one. Try asking it another way.")
  }
  return answer
}

/** The key, encrypted with a password macOS keeps in the Keychain. */
export function keyStore(path: string) {
  return {
    connected: () => existsSync(path),
    async read(): Promise<string> {
      if (!existsSync(path)) throw new Error("I'm not connected to Gemini yet.")
      try {
        return (await safeStorage.decryptStringAsync(readFileSync(path))).result
      } catch {
        throw new Error("I couldn't unlock the saved Gemini key. Paste it again.")
      }
    },
    /** Checks the key with Google first, so a typing mistake never replaces a working one. */
    async save(input: unknown): Promise<void> {
      const key = typeof input === 'string' ? input.trim() : ''
      if (!/^[\w.-]{20,200}$/.test(key)) throw new Error("That doesn't look like a Gemini API key.")
      await request('', key)
      if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error("This Mac's Keychain isn't available, so the key was not saved.")
      writeFileSync(`${path}.new`, await safeStorage.encryptStringAsync(key), { mode: 0o600 })
      renameSync(`${path}.new`, path)
    },
  }
}
