# Job Leads: how it is wired (Dec 9 2026)

One page, one sheet, one handler. Written so it still makes sense in a few weeks.

## The chain

```
Finders (Luna, Atlas, Claude) -> Job Leads tab -> Handler (Claude Duet) verifies and scores
   -> Jobs tab (odds at or above the floor) or Long Shots tab (near misses)
   -> Dashboard page Personal > Job Leads   and   Morning brief, Job Leads section at the top
```

## Pieces

| Piece | Where | Notes |
| --- | --- | --- |
| Data | Google Sheet "Job Leads Data", folder COMMAND CENTER. Id `1vx4B-tQTa1WfhnkVQi3mF_RcotsQTVWKrX0bNeCdY4E` | README tab explains each tab. Listed in Command Center Data > Connected Sheets. |
| Tabs | `Jobs` gid 101, `Long Shots` gid 102, `Job Leads` gid 103, `History` gid 104, `Job Model` gid 105 | Jobs, Long Shots and History share one set of columns. |
| Odds | Column R is a formula on Jobs, Long Shots and History | Weights live in Job Model rows 2 to 6. Nobody types an odds number. |
| Settings | Job Model: odds floor 75, notify threshold 75, long shot floor 55 (proposed, JD to confirm), minimum pay 70000, last Claude check | Only JD changes the floors. |
| Page | `cc-jobs.js`, `cc-jobs.css`. Route `jobs`. Lazy group `jobs` in `cc-lazy.js` | Reached from the Personal page button "Job Leads". Back returns to Personal. Read only. |
| Reader | The hub's sheets reader (`sheets_url` in Command Center Data > Config) | Same as Growth Queue and every other page. No new web app, no keys in the repo. |
| Morning brief | Luna's daily email to JD's personal address | Job Leads section at the top. Reads Jobs and Long Shots. Blank when nothing qualifies. |
| Board | Messages tab of Command Center Data (the Switchboard repo is retired) | Handoff and change notices. |

## Rules

- Only high-odds jobs go on Jobs. Near misses go on Long Shots. Everything else is rejected on the Job Leads tab with a one-line reason.
- A job JD chooses to apply to goes on Jobs even below the floor. The page shows its real odds ring.
- Verify before filing: live, remote, open to New York, posted pay at least the minimum. If the posting cannot be read, the lead stays `manual-check` and JD or the handler checks it in a browser. Never guess.
- No emojis in the sheet or the page. No client names or dollar amounts from other sheets.
- Whoever changes the wiring updates this file, the README tab, the Connected Sheets note and the board in the same sitting.

## Retired

- Command Center Data tabs `Job Leads`, `Jobs`, `Job Model` (copied to the new sheet Dec 9; remove after all routines are repointed).
- The `job-search` GitHub repo (read only history since Dec 2).

## Why Personal looked broken before Dec 9

The shared styles for page header buttons, stat tiles and data grids were injected by `cc-health.js`. Since Dec 5 that file loads only when Health is opened, so Personal lost its layout until Health had been visited. They now live in `cc-shared.css`, which every page loads. Header buttons are also tagged so repaints no longer stack duplicates.
