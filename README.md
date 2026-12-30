# Study Tracker

A small Mac app for my internship prep plan: what to do now, whether I did it, and how the plan is going.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm start
```

## Edit the plan

Everything about the plan is in `seed/plan.json`: schedule, topics, targets, checkpoints and companies.
Edit it and reopen the app. If there's a mistake in the file, the app names it and leaves saved progress alone.

- Dates are `YYYY-MM-DD`. Periods, targets and checkpoints must stay in date order.
- If I already have LeetCode problems done, set `leetcodeStartingTotal`.
- Ticked checkpoint items are saved by position, so add new items at the end of a list.

## Saved progress

Stored only on this Mac: `~/Library/Application Support/Study Tracker/study-tracker.db`.
To back up, quit the app and copy that folder.

## Check it

```
npm test                               # schedule and database
npm run build && node tests/e2e.mjs    # the real app, with temporary data
```

To try another date without touching real data:

```
STUDY_TRACKER_DATA=/tmp/study-try STUDY_TRACKER_NOW=2027-01-20T19:30:00-06:00 npm start
```
