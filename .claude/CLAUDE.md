# Study Tracker

Small personal Mac app: Electron, React, TypeScript, SQLite. See README.md for running and testing.

## Workflow

- Never commit to `main`. Every change gets a feature branch (`feat/`, `fix/` or `chore/`) and a pull request. Lawrence decides when to merge.
- Do the work in a git worktree under `.claude/worktrees/`, branched from `origin/main`. Run `npm install` in a new worktree before testing.
- End commits written with Claude with: `Co-Authored-By: Claude <noreply@anthropic.com>`
- Before opening a pull request, run `npm run typecheck`, `npm test`, then `npm run build && node tests/e2e.mjs`. Don't rebuild while the e2e script is running.

## Rules that are easy to break

- Google, AI provider and database code stays in `src/main`, and so do all keys. Never read, print or commit `.env`. In a new worktree, link it: `ln -s ../../../.env .env`. The interface only uses `window.tracker`.
- Schedule logic in `src/shared` stays pure. Use the `America/Edmonton` zone name, never a fixed offset.
- Never write to Google Calendar without an approval, edit a whole series, or touch events the app doesn't own.
- Never test against real saved progress. Set `STUDY_TRACKER_DATA` to a temporary folder.
- No streaks, guilt wording, or red for missed days or days off. Light mode only.
- Keep it small. If a feature wasn't asked for, don't build it.
