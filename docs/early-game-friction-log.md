# Early-Game Friction Log

A fresh save played as a new player who likes sci-fi but has never played an idle game. Phone first (375 × 812), then spot checks on desktop. It runs from the first screen to about 2.5 hours in (Trade III, and the first route within reach). Times are in-game; I skipped waits with the dev tick.

## Verdict

The pieces are good: Home cards, the Industry "Best jobs" list, the belt card in the System view and the auto-haul loop. But nothing joins them up. **Next moves never offered a single lead in 2.5 hours.** Mining stalled twice with no explanation on phone. The bank never grew after the first sale, because nothing asks the player to sell again. The early game ends with a stall, not a choice.

## Fixed since this log

- **Fixed:** depletion is now tracked per system and belt (problem 1).
- **Fixed:** miners go idle when their belt runs dry, so Next moves offers "Mine …" or "Move to … to mine" (part of problem 2).
- **Fixed:** a stalled fleet's part-full hold now goes to HQ (part of problem 4).
- **Fixed:** belt timers in Activity name the system.
- **Built:** the starting constellation's high-sec systems are charted from the start, so leads and the Move list have named targets.
- **Built:** Next moves leads for training the next skill, selling, idle refinery and factory jobs, charting a system, and the road to a first Hauler one step at a time (problems 2, 3 and 7, up to adding the Hauler to a fleet).
- Still open: everything else below. See "Initiative — Early-Game Polish" in `Idleverse_DESIGN_PLAN.md`.

## Top problems, worst first

1. **Belt depletion is global per ore type, so mining stops for hours. This is a bug.** Belt IDs are shared across systems (`belt-ferrock`, `belt-corite`), and `beltPool` / `beltRespawnAt` are keyed only on that ID (`tickRunner.ts` around line 385, `galaxy.gen.ts` line 362). Emptying the home Ferrock belt (about 40 minutes in) made every Ferrock belt in the galaxy "mined out" for about 3.5 hours. Helkon Gate's Corite ran dry about 75 minutes after mining began. A new player's only income source stops twice in the first two hours.
2. **Next moves is silent all session.** The move-to-mine lead needs fleet state `idle`, but a ship on a dry belt stays `mining`. The lead also only searches charted systems, and a new player knows two. There's no "explore" lead, no "sell" lead and no "train next skill" lead. Trade leads need Trade III plus an idle fleet, and the only fleet is mining. Meanwhile Home already says "Needs you" for the very same states, so the two disagree.
3. **No reason to sell after minute 2.** Net worth climbs to 80K while the bank stays at 6.2K. The first sale screen talks the player out of selling ("5% below average. Holding it may pay more."). The first sale has no payoff moment: the headline net worth doesn't move, because the stock was already counted.
4. **The first fleet stalls with no explanation on phone.** "Standing by in New Aether" next to a green "Configured" status. The +/s rate quietly disappears. The 64% hold never unloads, because the auto-unload only starts at 80%. The real reason ("belt depleted, 3h 30m") appears only in the Activity rail, which is open on desktop but sits behind a small badge on phone.
5. **Restarting mining elsewhere takes five screens, two of them hidden.** Command → Change orders → Move the fleet (a list of "Uncharted system · Nothing known yet"; the route preview and "Move fleet" open below the fold). On arrival the fleet stays idle; Orders has no "Mine here". Then System view → a belt label that runs off the left edge or sits under another label → "Send Starter Mining Wing".
6. **"Refine all" looks like losing money.** Net worth drops from 14.8K to 6.3K and Home says "down 3.5K ISK in the last hour", because ore in the refinery leaves the count until the minerals come out.
7. **The first route is a long, invisible chain.** Spaceship Command 1 → Industrial 1 → build Thruster Nodes and Condenser Coils → Hauler → hire a pilot (30K + 1.6K/day) → make a fleet → a raw route form (native dropdown of 50 goods, two known systems, no profit hint). Nothing points the way.
8. **Phone layout and map problems.** Region labels overlap and clip. Systems are too small to tap at the default zoom, and a tap on home picked an uncharted neighbour. You can zoom into empty black space with no way back to home. Search only dims systems; it never moves the camera or lists results. The inspector covers about 60% of the screen, and the map stays pushed up after it closes. The four toasts from two skills completing cover about 80% of the screen.

## Bugs found along the way

- Depletion is keyed by ore type, not per belt (above).
- A ship on a dry belt keeps `activity: 'mining'`, which blocks the move lead.
- Fleet status contradicts itself while mining: the inspector says "HOLDING · Stationary" with an Idle icon, Command says "Standing by", the wing row says "mining".
- Setting course to an uncharted system shows its real name ("Abort warp to Helkon Gate").
- Belt counts disagree for Helkon Gate: the inspector says "Belts 4", the move list and system view say "3 belts".
- Typo: Trade I level reads "opens Opens the market".
- The produce numbers disagree: Produce says ore flow 2.00/s while Command says 4.8/s.
- Console error, repeated: `createRadialGradient ... non-finite` at `GalaxyGridView.tsx:493` when switching tabs.
- To check (may be caused by my time skipping): the move preview said "Flight time 45s" and the order then said "arrives in 59m 00s".

## What already works

- Home's four cards (Command / Produce / Earn / Grow) carry the best guidance in the game, e.g. "Train Trade to sell what you mine", "The refinery and the factory are both idle [Pick a refinery job]". But the game opens on Galaxy, not Home.
- The Industry panel: "Best jobs right now · Ferrock +17.3K/h · Refine all" and "Hull Plate +75.7K/h · Make 22". Clear, with a satisfying jump in net worth.
- The belt card in the System view: "Needs Astrogeology 1 [Open skills]" and "would mine about 4.43/s here [Send Starter Mining Wing]".
- The uncharted system card: "Nothing is known about this system yet. Fly there... to chart it." A good hook.
- Auto-haul from a remote belt runs by itself once it's set up.
- The Sell tab's price hints ("A good time to sell it"), the Hangar's "Build one in Industry" pointer, and the desktop Activity rail.
- Skill pacing: Trade I 2m, II 10m, III 1h puts routes around the 75-minute mark, which fits the early-game end, provided the hauler chain is signposted.

## What this means for the polish slices

- **Fix first:** make depletion per belt (system + belt), and reset a ship's activity when its belt runs dry. Without these, no amount of polish helps.
- **Retire the tutorial into Next moves:** add leads for sell (stock sitting at HQ, or a good price), explore (chart a neighbour), restart mining (dry belt, with the respawn time), next skill (queue empty, naming what it unlocks), and the hauler chain (one step at a time). Home and Next moves should read from the same source.
- **Starting market A→B→C still fits:** selling on day one with a broker fee, an early shortage a few jumps away, and showing the price move after the player's own sale. Add a visible "+ISK" moment on every manual sale, and frame net worth so refining doesn't read as a loss.
- **Phone pass:** a "home" button on the map, search that flies the camera, bigger tap targets at low zoom, label collision on regions and belts, collapse or merge toasts, a Mine here action on fleet orders, keep the route preview in view, and a short explanation of the stall on the fleet card instead of only in Activity.

## Raw log

## 0:00 First screen (375x812)
- No welcome, no framing. Lands on a zoomed-out galaxy of thousands of stars; home "New Aether" is a tiny label under overlapping region names.
- Next moves says "Nothing needs you right now." on the very first screen.
- Region labels overlap and clip at phone width (Outlaw Expanse / Drifter Corridor / Ancient Passage / ...Drift Wastes).
- Only cue is a small dot on "Grow" in the bottom bar.
- Net worth already reads +9.12/s with no explanation of where it comes from.
- Top tabs Galaxy / System / HQ: no hint what each is.

## 0:30 Skills (Grow)
- Skills sheet suggests Industry I / Trade I / Reprocessing I with only training times. Nothing says Trade I is what lets you sell the ore you're already mining.
- The best guidance is on Home ("Train Trade to sell what you mine"), but the game opens on Galaxy, not Home.
- "Home" in the bottom bar and "HQ" in the top tabs are the same screen under two names.
- Corp is "New Corp"; there's no moment to name it or to learn who you are.
- Skill rows show "x2", "x3" rank multipliers with no explanation.
- Typo: Trade I level reads "opens Opens the market".
- "NPC sell prices" is designer wording.
- Starting a skill scrolls the sheet so the "Training now" bar is off screen.
- Trade curve: I 2m, II 10m, III 1h, IV 6h, V 1d 12h. Routes (III) about 72 min in, which fits the early-game end.

## 2:30 Trade I done, first sale
- Three toasts stack and cover the top half of the phone screen at once.
- "Hauling Contracts: Storage pressure is building in an active fleet. These contracts lean toward hauling and balanced pilots..." is opaque, and "contracts" sounds like missions.
- "New system unlocked: market is now online." In a space game "system" reads as a star system. Lower-case "market".
- Earn tab appears in the bottom bar (good), but nothing points at it.
- Sell screen: the first message to a new player is "Ferrock is 5% below average. Holding it may pay more." It talks them out of the first sale.
- "Sell everything" asks for confirmation with a warning about refinery and factory inputs the player doesn't have yet.
- The first sale has no payoff: no "+1.2K ISK" moment. The top bar shows net worth, which already counted the ore, so the headline number doesn't move at all. Only the small "in the bank" line changes.
- The first sale is 1.2K ISK against a 5K starting bank, so it feels small.
- After selling: "Nothing to sell yet. Ore and goods land here when haulers reach HQ." Who are the haulers?

## 5:00 Back to the map
- Command tab is clear: fleet, belt, rate, hold. Good.
- Opening the Galaxy view from Command opened the fleet inspector, which covers about 60% of the phone screen. Tags "HOLDING", "BALANCED" and "1 wings" are jargon.
- After closing the inspector, the map stays shifted up: the galaxy is a thin strip at the top and most of the screen is empty.
- Next moves still says "Nothing needs you right now." with 1,224 Ferrock waiting and the market open. There's no lead to sell, explore or train.
- Tapping the home system at the default zoom does nothing: targets are too small on a phone.
- Zooming in (wheel, as a pinch would) on the home system landed on empty black space. Nothing shows where home is or brings you back.
- Search only dims the systems that don't match. Typing "New Aether" plus Enter doesn't move the camera or list results. A lost player can't find home.
- After the first sale there's nothing to do and no sign of what comes next: the fleet mines, ore piles up, and the player waits.

## 7:00 First look around
- Selecting a system on a phone needs two taps on a precise point (the first only previews). At default zoom the home star and its neighbours overlap, so my tap on home picked an uncharted neighbour 6.9 LY away. (My mouse-based emulation skips the preview step, so I'm only sure of the overlap part.)
- The uncharted card is a good hook: "Nothing is known about this system yet. Fly there... to chart it." with Set course.
- Bug: setting course to an uncharted system shows its real name in "Abort warp to Helkon Gate".
- Who is warping? The mining fleet stays home; "you" move. The game never says what "you" are (a flagship? the director?). Selling then happens wherever "you" are, while the ore sits at HQ: goods sell remotely without moving.
- Arrival has no moment: no "You charted Helkon Gate", no reveal of what's there. The card just switches to "You are here".
- Market "Hub · takes a fleet" is cryptic until you know that trades move prices.
- The inspector card covers the bottom third of the map; Next moves disappears whenever a card is open.

## 8:00 Produce, before any industry skill
- Produce opens an old-style "Fleet Mining Operations" panel (legacy look, not the new shell). At phone width the tags overlap ("1/1 STAGED operational") and the stat cards stack into a long column.
- Numbers disagree: Produce says ore flow 2.00/s, Command says 4.8/s, the top bar says +9.65 ISK/s.
- Jargon: "storage target currently backing its ore flow", "staged", "1 wings extracting", "1 fleets contributing".
- Home's card said "Train Reprocessing or Industry to start refining and building", but the Produce tab itself doesn't say that. It shows mining instead.

## 12:00 Industry and Reprocessing I done
- Four toasts stack at once ("advanced" plus "New system unlocked" for each skill) and cover about 80% of the phone screen until dismissed one by one.
- Home is excellent here: "Produce: Needs you. The refinery and the factory are both idle. [Pick a refinery job]". Next moves on the map still says "Nothing needs you right now." The two disagree.
- The new Industry panel is clear: "Best jobs right now · Ferrock +17.3K/h · Refine all · 36 batches". Good.
- The factory says "Not enough materials for any recipe." with no hint of what to make first or what is missing.
- The Produce tab shows the old mining panel before Industry I and the new Industry panel after: same tab, two different looks.
- Bug: console error "createRadialGradient ... non-finite" from GalaxyGridView.tsx:493 after switching tabs.

## 15:00 to 45:00 Refining, first build, and mining stalls
- "Refine all" made net worth drop from 14.8K to 6.3K and Home read "down 3.5K ISK in the last hour". Ore in the refinery leaves the count until minerals come out. To a new player, the right move looks like losing money.
- The factory then offers "Hull Plate +75.7K/h · Make 22". Clear and satisfying. Net worth jumps to 30-48K.
- The Inbox hit 51 unread from "Refinery batch complete" spam (one per batch).
- **Biggest problem: the home belt runs dry about 40 minutes in and respawns in about 3.5 hours.** The fleet just switches to "Standing by in New Aether", Command shows a green "Configured" status, and the top bar's +/s rate vanishes. Nothing explains that the belt is mined out, and Next moves offers nothing.
- The fleet keeps 480 Ferrock (64% hold) that never unloads, because the auto-unload only starts at 80%. The "Haul everything to HQ" button only appears once the fleet is away from home.
- Fixing it means: Command > Change orders > Move the fleet. The list is mostly "Uncharted system · Nothing known yet"; Helkon Gate is the only named one. Its route preview and "Move fleet" button open below the fold, so the tap seems to do nothing.
- The preview says "Flight time 45s"; after Move it says "arrives in 59m 00s". (This may be an artifact of my time skipping, so check it.)
- Belt counts disagree: the inspector says "Belts 4", the move list says "3 belts", the system view says "3 belts".
- On arrival the fleet stays idle; it doesn't start mining. The Orders screen has no "Mine here". You have to know to tap "Open system", then a belt label.
- System view at phone width: belt labels run off the left edge and overlap ("BELT · LOCKED" on top of "OUTER BELT · MINED OUT"), and "Belt I" is hidden under another label. Its card is excellent, though: one deposit needs Astrogeology 1 [Open skills], the other says "would mine about 4.43/s here [Send Starter Mining Wing]".
- Another belt at Helkon Gate is already "mined out", so nearby ore is scarcer than it looks.

## 45:00 to 2:30 Trade III, toward a first route
- Remote mining hauls itself home (good): the fleet shuttles Helkon Gate to New Aether automatically.
- Trade II (10m) plus Trade III (1h) done about 77 minutes later. **Next moves stayed "Nothing needs you right now." for the entire session.** Not once did it offer a lead.
  - Why (from code): the move-to-mine lead needs fleet state 'idle', but a ship on a dry belt stays 'mining'. It also only searches charted systems, and only two are charted. There is no "explore" lead. Trade leads need Trade III plus an idle fleet, and the only fleet is busy mining.
- The Corite belt at Helkon Gate also ran dry, about 75 minutes after I started it; respawn about 3.5h. The belt pool looks keyed by ore type ('belt-corite', 'belt-ferrock'), not by system. If depletion is global per ore, moving to another system doesn't help. **Check this; it may be the root cause of the stalls.**
- Fleet status contradicts itself while mining: the inspector says "HOLDING · Stationary" with an Idle icon, Command says "Standing by in Helkon Gate", and the wing row says "mining".
- The bank never moved from 6.2K after the first sale. Net worth reached 80K, almost all of it stock at HQ. Nothing ever prompted another sale. The Sell tab did say "Hull Plate is 7% above its average. A good time to sell it.", but only if you open it.
- Routes tab at Trade III: "0 of 1 slots · New route" opens a raw form with native dropdowns (fleet, 50 goods, buy at, sell at, amount). Only two systems are known. Nothing suggests what's profitable. The only fleet in the list is the mining fleet.
- To get a hauler for routes, the player has to discover all of this alone: Spaceship Command 1 → Industrial 1 → build Thruster Nodes and Condenser Coils (needs minerals not yet mined) → Hauler (12 hull plate, 4 thruster, 4 coil) → hire a pilot (30K up front plus 1.6K/day, "Need 23.8K more") → make a fleet → route. None of it is signposted.
- Hangar: "No hulls in the hangar. Build one in Industry." (good pointer). The pilot cards repeat the confusing "Storage pressure is building..." text.
- A corp post (Relay: 200K ISK + 20 hull plate + 10 sensor clusters + Starbase Logistics, which needs Industry 2 and Trade 2) is well beyond 2.5 hours for this player.

## Desktop spot check (after 2.5h)
- Region labels are readable and don't clip. The map fills the screen with Next moves at the bottom left.
- The Activity rail is open by default and explains the stall plainly: "Ferrock Belt respawn · Belt · belt depleted · 4h 26m", "Corite Vein respawn · 6h 08m", plus "Skill queue empty / Factory idle / Refinery idle". On phone this all sits behind the small number badge in the top bar.
- The desktop sidebar has no Home entry; Home is only the HQ tab. On phone it's both.
- Next moves is just as empty on desktop, so it's a logic gap, not a layout one.
