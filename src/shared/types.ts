// The contract between main, preload, renderer and tests.
/** Local calendar date in the plan's time zone, YYYY-MM-DD. */
export type ISODate = string
export type BlockType = 'leetcode' | 'java_sql' | 'redo_ai' | 'project' | 'review'

export interface ScheduleBlock {
  day: number // ISO weekday, 1 = Monday
  type: BlockType
  title: string
  coreStart: string // HH:MM, local
  coreEnd: string
  breakMinutes: number
  optionalStart: string
  optionalEnd: string
  extraLimitMinutes: number
  seriesId: string
}
export interface Period {
  start: ISODate
  end: ISODate
  label: string
  algorithms: string[]
  tuesday: string[]
  thursday: string[]
  saturday: string[]
}
export interface TimelineRow { what: string; start?: ISODate; end?: ISODate; estimate?: boolean }
export interface Company {
  name: string
  tier: 'main' | 'next' | 'later'
  role: string
  looksFor: string
  screening: string // may be ''
  check: string // may be ''
  haveReady: string // may be ''
  timeline: TimelineRow[]
}
export interface Plan {
  timeZone: string
  start: ISODate
  end: ISODate
  leetcodeStartingTotal: number
  schedule: ScheduleBlock[]
  periods: Period[]
  dayTasks: Record<ISODate, string>
  leetcodeTargets: { date: ISODate; total: number }[]
  checkpoints: { date: ISODate; items: string[] }[]
  companyTimelineForAll: TimelineRow[]
  companies: Company[]
}

/** 'planned' only returns a block to untouched. Days with no record are planned. */
export type BlockStatus = 'planned' | 'started' | 'done' | 'partial' | 'missed' | 'off'
export interface BlockRecord {
  date: ISODate
  status: BlockStatus
  minutesDone: number
  reason: string
}
export type ProblemResult = 'alone' | 'help' | 'missed'
export interface Problem { id: number; date: ISODate; name: string; topic: string; result: ProblemResult }
/** A recording of working through a problem. `file` is its name in the app's own videos folder. */
export interface Video { id: number; date: ISODate; title: string; description: string; tags: string[]; file: string }

export interface AppState {
  plan: Plan
  blocks: BlockRecord[]
  problems: Problem[]
  videos: Video[]
  /** Ticked checkpoint items, as `${checkpoint date}:${item index}`. */
  ticks: string[]
  /** Add to Date.now(). Zero unless STUDY_TRACKER_NOW is set. */
  clockOffsetMs: number
  /** True once a Gemini key is saved. The key itself never leaves the main process. */
  helperConnected: boolean
}

/** window.tracker. Every write returns the fresh state. Rejects with a readable Error on invalid input. */
export interface TrackerApi {
  getState(): Promise<AppState>
  /** minutesDone is required for 'partial'; main sets it for every other status. */
  setBlock(date: ISODate, status: BlockStatus, opts?: { minutesDone?: number; reason?: string }): Promise<AppState>
  addProblem(p: { name: string; topic: string; result: ProblemResult }): Promise<AppState>
  deleteProblem(id: number): Promise<AppState>
  setTick(id: string, done: boolean): Promise<AppState>
  /** Copies the video into the app's folder. */
  addVideo(file: File, details: { title: string; description: string; tags: string[] }): Promise<AppState>
  /** Moves the app's copy to the Trash. */
  deleteVideo(id: number): Promise<AppState>
  /** Checks a Gemini API key with Google, then saves it encrypted. */
  connectHelper(key: string): Promise<AppState>
  /** Asks the helper. onText gets each piece of the answer as it arrives; resolves when the answer is complete. */
  ask(question: string, onText: (text: string) => void): Promise<void>
}
