# Health sections and sleep wiring (Dec 9 2026)

Health is a hub with four pages: Overview, Workout, Food, Sleep. Routes: `health`, `workout`, `food`, `sleep`.
Files: `cc-health-sections.js` (pages and nav), `cc-health-food.js` (Food), `cc-health-sleep.js` (combined sleep graph).
All are in the lazy `health` group in `cc-lazy.js`.

## Sleep: where each device comes from

All tabs are in the Health Data workbook `1f1EsQ-qwlJ4U_e7Qv77mUuQfaFov4Ye4rquoGlX6k9w`.

| Source | Tab (gid) | Feeds |
| --- | --- | --- |
| Oura Ring, direct from the Oura API | Oura Sleep (1982450380) | Oura line, sleep score |
| Apple Health, both devices | Sleep Sessions All (1333735244) | Apple Watch line, and Oura's copy |
| Merged night per day | Sleep (87092156) | old Health Sleep card, wall tile |

Apple Health holds both devices. Oura writes whole 30 second multiples to HealthKit. The Apple Watch writes
fractional seconds. `cc-health-sleep.js` uses that to tell them apart, so the Watch line is the fractional sessions.

Rules in the graph: a night is keyed by the day it ends. Under 2 hours asleep is a nap and is skipped. An Oura API row
starting between 10 AM and 6 PM is the known late-sync glitch and is ignored. Duplicate sessions are dropped. The Oura API
row wins over its Apple Health copy. Combined is the average when both have the night, else whichever has it. Watch
filling an Oura gap, and Oura filling a Watch gap, are counted on the Sleep page.

## Food: extra nutrient columns

The Food Log tab (gid 778824896) keeps columns A to G and the weight plan in I to K. Optional nutrient columns go to the
right, found by header name in row 1, so order does not matter: `fiber_g`, `sugar_g`, `creatine_g`, `caffeine_mg`,
`sodium_mg`, `water_oz`. Blank means not logged, never zero. Until a column is filled, creatine grams, caffeine mg and
the psyllium fiber (4 g) are read from the item text. Sugar, sodium and water show "not logged" until Luna starts writing them.
Goals and limits live in `NUTS` at the top of `cc-health-food.js` (fiber 30 g, sugar 36 g limit, creatine 5 g,
caffeine 400 mg limit, sodium 2300 mg limit, water 100 oz).
