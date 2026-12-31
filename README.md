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

## The helper

The face on Today answers questions about the plan, using Claude. Everything else works without it. To connect it:

1. Install Anthropic's command line tool: `curl -fsSL https://platform.claude.com/install/ant.sh | sh`
2. Run `ant auth login` and approve in the browser. This needs a Claude Console account, which is separate from claude.ai and bills for each question.

Setting `ANTHROPIC_API_KEY` before `npm start` works too.

- Each question sends Claude the plan, block statuses, recent problems and checkpoint ticks. Reasons for days off and calendar IDs are never sent. Claude Opus 5.6 needs 30-day data retention at Anthropic.
- The conversation is forgotten when the app closes.
- It only reads. It can't see Google Calendar yet, only the study blocks in the plan.
- An ElevenLabs voice would go in `src/renderer/src/voice.ts`.

## Check it

```
npm test                               # schedule and database
npm run build && node tests/e2e.mjs    # the real app, with temporary data
```

To try another date without touching real data:

```
STUDY_TRACKER_DATA=/tmp/study-try STUDY_TRACKER_NOW=2027-01-20T19:30:00-06:00 npm start
```
