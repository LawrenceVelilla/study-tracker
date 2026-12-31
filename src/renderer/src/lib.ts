import { useState } from 'react'
import type { AppState, ISODate, TrackerApi } from '../../shared/types'
import type { HelperStore } from './Helper'

declare global {
  interface Window {
    tracker: TrackerApi
  }
}

export interface ScreenProps {
  state: AppState
  now: Date
  today: ISODate
  helper: HelperStore
  onState: (s: AppState) => void
}

/** Runs one write at a time, keeps the fresh state, and holds a readable error for inline display. */
export function useAct(onState: (s: AppState) => void) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function act(write: () => Promise<AppState>): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    try {
      onState(await write())
      setError('')
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { act, error, busy }
}

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** True when a plain key press should be treated as a shortcut. */
export function isShortcut(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return false
  const el = e.target as HTMLElement
  return !el.closest?.('input, textarea, select, [contenteditable]')
}

const utc = (date: ISODate) => new Date(`${date}T00:00:00Z`)
const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
const shortFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
/** Wed, Jan 20 */
export const fmtDay = (date: ISODate) => dayFormat.format(utc(date))
/** Jan 20 */
export const fmtShort = (date: ISODate) => shortFormat.format(utc(date))
export const fmtRange = (start: ISODate, end: ISODate) =>
  start.slice(0, 7) === end.slice(0, 7)
    ? `${fmtShort(start)}–${Number(end.slice(8))}`
    : `${fmtShort(start)} – ${fmtShort(end)}`

/** 'HH:MM' to '7:00 PM' */
export function fmtClock(time: string): string {
  const [h, m] = time.split(':')
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`
}

export function fmtMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ')
}
export const minutesBetween = (from: Date, to: Date) => Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 60000))
export const fmtHours = (minutes: number) => String(Math.round(minutes / 6) / 10)
