# HQ Build Plan

> **Status:** Built, December 2026. "What was built differently" lists where the game departs from this plan.
> **Last updated:** December 2026
> **Mockup:** https://claude.ai/artifact/UQ8jRHdbaKSBAXEeKEBXsH

## What was built differently

| Plan | Built |
|---|---|
| Decision 1 | Wages are charged |
| Last 500 trade runs | Last 400 runs and 300 fights. Counts of runs and fights per route and fleet go back 7 days even when the runs themselves are no longer listed |
| Hourly figures for 7 days | Hourly figures for 14 days, so a week can be compared with the week before. Amounts per fleet, route, ship and system go back 7 days |
| Last 500 events | Last 500. When full, the oldest event of the most common kind goes first, so ranks outlast everyday discoveries |
| Data functions in `src/game/selectors/hq/` | In `src/ui/features/hq/model/`, beside the views that use them |
| Income per system | Shown as net marks: sales less purchases at that system. One end of a trade route is therefore negative |
| A past period | Net worth, cash and assets show their values at the end of that period |

Time a fleet spends flying with cargo counts as work. Only empty flights count as "Flying empty".

## In short

HQ becomes the place to review the corporation and understand its state. An Overview dashboard sits beside eight sections: Fleets, Crew, Assets, Territory, Trade, Industry, Money and Progress. Each section has its own views and a browse list for drilling down.

The game kept almost no history before this, so recording came first. Everything after that is built one section at a time, and the game stays playable after every step.

## Rules

1. **HQ gives no orders.** Its only links out are "Show on map" and "Open in Command".
2. **Only real numbers.** A figure appears only if the game calculates or records it. Nothing is estimated to fill a chart.
3. **Numbers compare.** A figure for a period shows the change from the period before.
4. **Cut-off text stays readable**, and controls keep their size when their content changes.
5. **Desktop first.** Layouts must work from 1010px wide.

## What the mockup shows that the game does not have

| Mockup | In the game today | Plan |
|---|---|---|
| Pilot pay as a cost | Wages and "runway" are shown when hiring, but no marks are ever taken | Decision 1 |
| Repairs as a cost | Ships repair for free while idle | Drop the cost. Show condition and time to full repair |
| Ships lost as a cost | Ships are damaged, never destroyed | Drop the cost. Show cargo taken by pirates |
| Influence in percent | Influence is points, earned and spent per region | Show points earned, spent and held |
| Earnings per ship and pilot | Marks are earned by a fleet, not by a ship | Record ore per ship. For trade and fights, show the fleet's figure and label it as the fleet's |
| 7-day charts, past runs, records, event log | Net worth readings last until the page closes. Fights, discoveries and notifications keep short lists. A route keeps only its last run | Step 1 records them |

## Decision 1: pilot wages

**Recommended: charge them.** The hiring screen already shows a wage and a runway, so players are told about a cost that never arrives. Wages are 1,000 to 5,000 mk per pilot per day, so 20 pilots cost about 60K a day. They would be taken a little at a time, stop at zero marks and never create a debt.

**Otherwise:** remove wages and runway from the hiring and pilot screens, and leave them out of HQ.

## Step 1: Recording

New folder `src/game/history/`. It is saved with the game as an optional `history` field, so existing saves load unchanged and the save version stays at 6.

| Record | Kept for |
|---|---|
| Net worth, cash and its parts; marks in and out by source; amounts per fleet, route and factory line; influence per region | Every 5 minutes for 24 hours, every hour for 7 days, every day after that |
| Finished trade runs: route, fleet, goods, units, cost, income, start, end, cargo lost | Last 500 |
| Events: ranks, research, fights, raids, discoveries, posts, contracts | Last 500 |
| Records: best run, best 24 hours, biggest bounty and similar | Always |

**marks sources.** Every place that pays or charges marks goes through one function that names the source. About 25 places do this today, in the tick, `src/game/paths`, `src/game/systems` and `gameStore.ts`.

- **In:** Trade, Industry, Mining, Bounties, Exploration. Goods sold by hand count by type: ore and minerals as Mining, built goods as Industry, research cores as Exploration.
- **Out:** Goods bought, Couriers, Hiring, Posts, Charters, Expeditions, Other fees, and Wages if charged.
- **Loans** are listed apart, since borrowing is not income.

**Time away.** Offline progress already runs the same tick in one-minute steps, so history fills in for time away too, up to the 24-hour limit.

**Done when:**
- A 72-hour simulation of each focus shows recorded marks equal to the real change in marks, with nothing left over.
- A full history stays under 400 KB. Browsers usually allow about 5 MB per site.
- Offline and live play record the same totals.

## Step 2: HQ frame and Overview

- Section tabs, views, browse list, breadcrumbs, time range (1 hour, 24 hours, 7 days, since last visit) and dragging across the time strip to pick a period.
- The HQ location is kept in `uiStore`, so Back works and notifications can link to a page.
- Shared chart parts in `src/ui/primitives/charts`: line, bars, stacked bars, flow and heat strip, each with hover values.
- The Overview, as in the mockup. It replaces the four cards (Command, Produce, Earn, Grow) in today's HQ. Next moves on the map and the markers on the dock keep doing that job.

**Done when:** the Overview shows real figures on a new save, a mid-game save and a late-game save, including clear empty states.

## Steps 3 to 6: Sections

Each step adds data functions with tests in `src/game/selectors/hq/`, then the views in `src/ui/features/hq/`.

| Step | Section | Views | Mostly built from |
|---|---|---|---|
| 3 | Fleets | Right now, Performance, Wings, Ships, Fights | `fleets.ts`, `runningTimers.ts`, combat log, history |
| 3 | Crew | Pilots, Training, Licences | Pilot records, `selectors/licences.ts` |
| 4 | Assets | Everything, On the way, Not in use, Materials | HQ stock, `stationGoods.ts`, post storage, cargo holds, couriers, ships |
| 4 | Money | In and out, Net worth, Costs, Report | History, `computeNetWorth` |
| 5 | Trade | Routes, Runs, Stations, Contracts, Standings | Routes, `routeHealth.ts`, run records, `contracts.ts` |
| 5 | Industry | Production, Jobs, Blueprints | Factory lines, research and copy jobs, history |
| 6 | Territory | Map, Influence, Systems, Posts, Charter, Discoveries | `operations.ts`, `posts.ts`, `charters.ts`, discoveries |
| 6 | Progress | Ranks, Coming up, Event log, Records | `ranks.ts`, `runningTimers.ts`, history |

The button that adds or drops a focus sits in HQ today. In Step 2 it moves to the Paths panel, so HQ stays free of commands. Progress shows ranks read-only.

Assets must add up: the total of everything listed plus cash, less loans, has to equal the net worth shown in HQ. The top bar shows cash, so a sale visibly raises it. A test checks this.

## Step 7: Search, report and finish

- Search across ships, pilots, goods, systems, routes and contracts.
- The written report for a chosen period, made only of recorded figures.
- Speed check on a late-game save, since HQ updates while the game runs.
- Remove what the new HQ replaces, then update the architecture and design docs.

## What players will notice

- History starts when Step 1 is installed. Charts on an existing save begin nearly empty and fill as time passes.
- Sections with nothing in them yet still show, with a line saying what fills them.

## Not included

- Phone layout, while desktop comes first.
- Giving orders from HQ.
- Balance changes other than Decision 1.
