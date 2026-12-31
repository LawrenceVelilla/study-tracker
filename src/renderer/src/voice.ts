/**
 * The place for ElevenLabs. While `voice` is null the helper only writes.
 *
 * To add it: request the audio in the main process, next to agent.ts, so the key never reaches this window.
 * Send the bytes over the preload bridge and play them with Web Audio, which needs no CSP change.
 * Pass the loudness to onLevel as it plays, and the face moves with the voice.
 */
export interface Voice {
  /** Resolves when the audio ends. onLevel takes the current loudness, 0 to 1. */
  say(text: string, onLevel: (level: number) => void): Promise<void>
  stop(): void
}

export const voice: Voice | null = null
