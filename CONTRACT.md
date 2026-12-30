# Shared contract (MVP)

Types: `src/shared/types.ts`. Do not change them without the orchestrator.

## `src/shared/schedule.ts`: pure, no Electron or database imports

```ts
zonedToUtc(date: ISODate, time: 'HH:MM', timeZone: string): Date
localDate(now: Date, timeZone: string): ISODate
addDays(date: ISODate, n: number): ISODate
isoWeekday(date: ISODate): number                 // 1 = Monday
mondayOf(date: ISODate): ISODate
coreMinutes(b: ScheduleBlock): number             // length minus break
blockOn(plan, date): ScheduleBlock | null         // null on Friday and outside the plan
periodOn(plan, date): Period | null
topicsOn(plan, date): string[]                    // by block type; review → []
taskOn(plan, date): string | null                 // dayTasks entry
nowView(plan, blocks, now: Date): NowView
weekCore(plan, blocks, monday): { done: number; planned: number }   // minutes
leetcodeTotal(plan, problems): number             // starting total + 'alone' + 'help'
nextTarget(plan, date): { date; total } | null    // first target on or after date
nextCheckpoint(plan, date): { date; items; daysLeft } | null
activityGrid(plan, blocks, today): GridCell[][]   // one array per week, 7 cells Mon..Sun
leetcodeGrid(plan, problems, today): GridCell[][]

type NowView =
  | { kind: 'current'; date; block; endsAt: Date; status: BlockStatus }  // inside core time and not answered
  | { kind: 'next'; date; block; startsAt: Date }     // otherwise: next unanswered core block
  | { kind: 'finished' }                              // nothing left in the plan
type GridCell = { date: ISODate; level: 0 | 1 | 2 | 3; mark: 'none' | 'off' | 'future' | 'free'; label: string }
```

Answered = done, partial, missed or off.
Activity level: 0 nothing, 1 under half, 2 half or more, 3 all core minutes.
LeetCode level: number of problems logged that day, capped at 3 (every result counts as activity).
Mark precedence: level > 0 → 'none'; status off → 'off'; Friday → 'free'; after today → 'future'; otherwise 'none'.
A missed day and an unanswered day look identical. Labels: "Wed Jan 13: LeetCode, 150 of 150 min" / "Wed Jan 13: 2 problems".

## `src/main/`
`db.ts` exports `openDb(path: string, plan: Plan)` returning an object with sync versions of the
`TrackerApi` writes plus `blocks()`, `problems()`, `ticks()` and `close()`. `addProblem` takes the date
as an extra last argument. Dates must have a block in the plan for `setBlock`.
Environment: `STUDY_TRACKER_DATA` = data folder, `STUDY_TRACKER_NOW` = fake start time (ISO).

## Rules
Edmonton stays at UTC-6 all through 2027. Never hardcode an offset. No streaks, no guilt wording,
no red for missed days or days off. No reallocation, notifications or Google code in the MVP.
