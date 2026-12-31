import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { APICallError, streamText, type LanguageModel, type ModelMessage } from 'ai'
import type { HelperModel } from '../shared/types'

const local = process.env.STUDY_TRACKER_AI_URL // tests use a local server
const at = (path: string) => (local ? { baseURL: local + path } : {})

interface Provider { name: string; env: string; open: (apiKey: string) => (model: string) => LanguageModel }

/** `env` is the provider's line in the key file. To add a provider, install its @ai-sdk package and add it here. */
const PROVIDERS = {
  google: { name: 'Gemini', env: 'GEMINI_API_KEY', open: (apiKey: string) => createGoogle({ apiKey, ...at('/v1beta') }) },
  openai: { name: 'OpenAI', env: 'OPENAI_API_KEY', open: (apiKey: string) => createOpenAI({ apiKey, ...at('/v1') }) },
  anthropic: { name: 'Claude', env: 'ANTHROPIC_API_KEY', open: (apiKey: string) => createAnthropic({ apiKey, ...at('/v1') }) },
} satisfies Record<string, Provider>

/** The menu, cheapest first for each provider. To add a model, add a line. Names and prices: https://models.dev */
const MODELS: { id: string; name: string; provider: keyof typeof PROVIDERS }[] = [
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', provider: 'google' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', provider: 'google' },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', provider: 'openai' },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', provider: 'openai' },
  { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', provider: 'openai' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', provider: 'anthropic' },
  { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6', provider: 'anthropic' },
  { id: 'claude-opus-5-6', name: 'Claude Opus 5.6', provider: 'anthropic' },
]

export type Keys = Record<string, string | undefined>
export const KEY_NAMES = Object.values(PROVIDERS).map((p) => p.env)

/** The menu for the window: which models exist and which have a key, never the keys. */
export const listModels = (keys: Keys): HelperModel[] =>
  MODELS.map(({ id, name, provider }) => ({ id, name, provider: PROVIDERS[provider].name, ready: !!keys[PROVIDERS[provider].env] }))

/** What to tell the user. The SDK's own errors hold the whole request, so they never leave this file. */
function explain(error: unknown, { name, env }: Provider): string {
  if (!APICallError.isInstance(error)) return 'The answer was cut off. Try asking again.'
  const status = error.statusCode
  const body = error.responseBody ?? ''
  if (!status) return `I can't reach ${name}. Check your internet connection.`
  // Google answers 400, not 401, for a key that doesn't exist.
  if (status === 401 || status === 403 || body.includes('API_KEY_INVALID')) return `${name} didn't accept the key. Check ${env} in the key file.`
  // Running out of credit is a 400, 402 or 429, depending on the provider.
  if (status === 402 || /credit.?balance|insufficient_quota|spend_limit/i.test(body)) return `The ${name} credit or spending limit has run out.`
  if (status === 429) return `${name} has reached its limit for now. Try again in a minute.`
  if (status === 404) return `Your ${name} key can't use this model. Choose another one.`
  if (status >= 500) return `${name} is having trouble right now. Try again in a minute, or choose another model.`
  return `${name} could not answer (error ${status}). Try another model.`
}

/** Streams one answer and returns all of it. */
export async function streamAnswer(model: unknown, keys: Keys, instructions: string, messages: ModelMessage[], onText: (text: string) => void): Promise<string> {
  const chosen = MODELS.find((m) => m.id === model)
  if (!chosen) throw new Error('Choose a model first.')
  const provider: Provider = PROVIDERS[chosen.provider]
  const key = keys[provider.env]
  if (!key) throw new Error(`There is no ${provider.env} in the key file.`)
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error(`${provider.env} in the key file has a space or an odd character in it.`)

  let answer = ''
  let finish = ''
  try {
    const { stream } = streamText({
      model: provider.open(key)(chosen.id),
      instructions,
      messages,
      reasoning: 'low',
      maxOutputTokens: 4000, // includes any thinking
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(90_000),
      providerOptions: { openai: { store: false } }, // OpenAI keeps answers for later use unless told not to
      onError: () => {}, // thrown below; the default prints the whole request
    })
    for await (const part of stream) {
      if (part.type === 'error') throw part.error
      if (part.type === 'text-delta') { answer += part.text; onText(part.text) }
      if (part.type === 'finish') finish = part.finishReason
    }
  } catch (error) {
    throw new Error(explain(error, provider))
  }
  if (finish === 'content-filter' || (finish === 'stop' && !answer.trim())) throw new Error("I couldn't answer that one. Try asking it another way.")
  if (!answer.trim() || (finish !== 'stop' && finish !== 'length')) throw new Error('The answer was cut off. Try asking again.')
  return answer
}
