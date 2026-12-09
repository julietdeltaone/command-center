# Education and Business Expenses: how they are wired (Dec 9 2026)

No data lives in this repo. Both pages read private sheets at run time through the hub sheets reader.

## Education

| Piece | Where |
| --- | --- |
| Data | Sheet "Education Data", Drive folder COMMAND CENTER > Education. Id `1iZKf0D8Y2EUy5B4I6VW8xNNAtL14AMLt0VzQHD3IVg4` |
| Tabs | Answer gid 11, Clarkson Ledger 12, Clarkson By Term 13, Other Costs 14, Missing Records 15, Program 16, README 0 |
| Page | `cc-education.js`, styles in `cc-personal.css`. Route `education`, lazy group `education` in `cc-lazy.js`. Button "Education" on the Personal page |
| Rule | Only figures printed on a document or stated by JD. No estimates, no totals of our own, no tax math |
| Keeping it current | When a record arrives, add it to the sheet, mark the row Verified, and set the Missing Records row to Received with a date |
| Retired | `mba_funding_plan_v2` (parent contribution scenarios). Left untouched in Drive |

## Business Expenses

| Piece | Where |
| --- | --- |
| Data | Sheet "Business Expenses" in Business Data. Id `1K7cbAiKJXZST-dWqTFbDI6BQ4-L-31GnhY-wY4eQoAM`. A copy of the old 2026-05 Expenses Tracker, with new tabs P&L Summary (gid 9100), Needs Review (9101), Keep Current (9102) |
| Page | Business > Expenses (tab Business Expenses and tab Needs Review inside the Business information page, `cc-personal.js`) |
| P&L | P&L Summary reads the Expense Ledger by year and category and checks itself against the ledger NET. Income is typed in column C once reconciled |
| Old sheet | `2026-05_Expenses-Tracker` is now a stale copy. Do not edit it |

## Removed

- Personal > Certification Tracker (a Clarkson staff roster: CPR, FEMA and license dates). The sheet itself is still in JD's Drive and was not touched.
- Personal > Expenses and Personal > MBA Funding Plan tabs.

## Still to do (needs Command Center Data edit rights)

Register Education Data and Business Expenses in Command Center Data > Connected Sheets, and add them to the README tab.
