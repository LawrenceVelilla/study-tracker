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
Practice videos are copied into `videos` in the same folder, so the originals can be moved or deleted.
To back up, quit the app and copy the whole folder.

## The helper

The face on Home answers questions about the plan, using Gemini 3.5 Flash-Lite. Everything else works without it. To connect it:

1. In [Google AI Studio](https://aistudio.google.com), create a project and API key just for this app.
2. Set up billing. Google AI Pro includes $10 of API credit a month (**Claim monthly credits**), but it only applies while a prepaid balance, usually $5 or more, is above $0. Leave auto-reload off and set a monthly spend cap.
3. Paste the key into the box on Home.

The key is encrypted with the Mac's Keychain and saved as `gemini-key` next to the saved progress. To disconnect, quit the app and delete that file.

- Each question sends Google the plan, block statuses, recent problems and checkpoint ticks. Reasons for days off and calendar IDs are never sent. Without billing set up, Google may use questions to improve its products and have people read them.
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
