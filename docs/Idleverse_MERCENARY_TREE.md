# Mercenary Skill Tree

> **Status:** Built. Corporation skills are gone: what they opened is now bought as [licences](Idleverse_SYSTEM_BLUEPRINTS.md).
> **Last updated:** 23 December 2026
> **Code:** `mercenary.ts`, `mercenary.keys.ts`, `mercenaryRules.ts` and `mercenary.test.ts` in `src/game/tree`

The rules all four trees share (100 points, every node costs 1, at most 3 cornerstones, free moving of points) are in [Idleverse_EXPLORER_TREE.md](Idleverse_EXPLORER_TREE.md). This tree has 410 nodes: 291 skills, 84 notable skills, 15 cornerstones and 20 travel nodes. How it is drawn is in the tree section of [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).

## Regions

| Region | How it plays |
|---|---|
| Hard Miles | As many patrol fights an hour as possible: shorter regrouping, quicker respawns, winning runs, Dark space beats |
| Cold Trail | Hunting named leaders. Each one beaten also raises every other bounty for a day |
| Hired Shields | Staying near HQ: protection contracts, convoy escorts, better bounties within 5 jumps |
| Broken Gates | Strong pirates first, then strongholds |
| Bad Odds | Up to 3 ships, or damaged ones, taking fights others would refuse |
| Victor’s Share | Living off what pirates leave behind: goods, Shiftglass, Frigate hulls and better selling prices |


## Points

| Work | Experience |
|---|---|
| Won patrol fight or hunt | 1, plus 14 + 0.34 × the pirates’ strength |
| Pirate leader beaten | 400 |
| Protection contract finished | 130 |
| Stronghold taken | 1,500 |

The part that depends on strength counts in full for the first 750 wins, then falls with (750 ÷ wins)^1.5. It is kept in the counter `fightLessons`. Wins from before there was any experience count 1 each.

| After | Goal | Hard Miles | Hired Shields |
|---|---|---|---|
| 1 hour | 100–250 | 160 | 160 |
| 8 hours | 4,500 | 4,252 | 3,656 |
| 24 hours | 20,000 | 21,676 | 19,875 |
| 48 hours | 42,000 | 44,998 | 47,427 |
| 72 hours | 62,000 | 61,455 | 65,080 |
| 1 week | 100,000 | 100,353 | 104,030 |
| 2 weeks | 145,000 | 141,524 (22 points spent) | 145,491 (24 points spent) |

These were measured on day 0, before the last bounty changes.

## Balance

Net worth after 72 hours, average of 6 runs founded on different days, luck 1. Points went to the nearest notable skills of one region and no cornerstone was taken. 9 to 13 points were spent.

| Region | Worth at 72 h | Against no skills |
|---|---|---|
| No skills | 44.3M |  |
| Hard Miles | 58.7M | +32% |
| Cold Trail | 54.7M | +23% |
| Hired Shields | 51.9M | +17% |
| Broken Gates | 54.0M | +22% |
| Bad Odds | 55.7M | +26% |
| Victor’s Share | 54.5M | +23% |

Single Mercenary runs jump by 10M to 40M: Dark space patrols pay three to four times what Dim space ones do, and the simulated player only gets there by luck. That rule is older than the tree and also shows without skills. So this tree was judged on six days instead of three, and a difference of a few percent between regions means little.

### Full builds

A script filled 71 to 95 points with two or three cornerstones and the notable skills of two regions, on a one-week-old corporation. The simulated player carried on for three days. One run each, so read them as a rough size. A corporation that follows every suggestion day and night has about 23 points after two weeks.

| Build | Income against no skills |
|---|---|
| Leaders: Wanted List, Mad Dogs, Scar Tissue | 3.6× |
| Goods: Take It All, No Law Out Here, No Sleep | 3.2× |
| Cash: Cash Only, Sworn Shield | 1.5× |

The goal was about 3×. The leader build is a little over it.

### What was changed to get there

| Change | Reason |
|---|---|
| After the redesign: most small skills in Bad Odds and Victor’s Share raised by half, and Punching Up, Fence and Warm Goods raised | The new layout puts other skills near each start, and these two regions fell behind |
| Leader bounties count up to 100% instead of 150%; bounties of small, hurt and outmatched fleets have limits; Wanted List brings 1 more leader instead of 2 | The leader build earned 5.1× |
| Bounties, regrouping and home bounties in Hard Miles and Hired Shields cut by about half | The first version was 37% to 56% ahead |
| Longer patrol reach moved from Next Valley to Far Garrison | Hard Miles found Dark space early on two of three days |
| Dark space bounties, loot amounts and renown cut; renown counts 5 leaders at most | Full builds earned up to 11.5× |
| Limits on regrouping, on skipping it and on leader bounties | Same reason |
| Take It All costs regrouping time instead of bounty; Cash Only leaves no loot at all | Other skills cancelled their price |
| Fights teach by strength; leaders 400 experience instead of 300, contracts 130 instead of 200 | Two weeks gave 342,000 experience instead of 145,000 |
| Small bounty gains added or raised in Bad Odds, Victor’s Share, Hired Shields and Broken Gates | Over six days they were 11% to 16% ahead, behind the other trees |
| Two or three notable skills in every region but Broken Gates pay 1.5% to 5% more bounty | The whole tree averaged +17%, behind the other three |

## Cornerstones

| Region | Cornerstone | What it does |
|---|---|---|
| Hard Miles | **No Law Out Here** | Pirate groups in Dark space pay 25% more bounty. Pirate groups pay 15% less bounty |
| Hard Miles | **No Sleep** | Patrols regroup 25% faster after a fight. −15% combat strength for every fleet |
| Hard Miles | **Open Season** | 1 more pirate group lives in every Dim and Dark system. Pirate groups pay 8% less bounty. Pirates ambush and raid your fleets 50% more often |
| Cold Trail | **Final Duel** | Named leaders pay 100% more bounty. Named leaders are 50% stronger, for the same bounty |
| Cold Trail | **Wanted List** | 1 more named leader roams each region. Pirate groups pay 20% less bounty |
| Hired Shields | **Double Booked** | New protection contracts take 40% fewer hours for the same pay in all. New protection contracts ask for 40% more combat rating |
| Hired Shields | **Live Bait** | Pirates your escorts and belt guards beat pay 250% more bounty. Pirates ambush and raid your fleets 100% more often |
| Hired Shields | **Sworn Shield** | New protection contracts pay 70% more. Pirate groups pay 20% less bounty |
| Broken Gates | **All at Once** | Fleets do 100% more damage to strongholds each round. Assaults do 100% more hull damage to your fleets |
| Broken Gates | **Weeds Grow Back** | A stronghold you take is rebuilt 48 hours later and can be taken again, until it leaves the region. Strongholds pay 30% fewer marks for each stage and for taking them |
| Bad Odds | **Mad Dogs** | Patrols, hunts, escorts and belt guards take on pirates even when up to 7% weaker themselves, instead of only when 15% stronger. Patrols, hunts, raids and ambushes do 200% more hull damage to your ships |
| Bad Odds | **One-Ship War** | +150% combat strength for a fleet of one ship. −25% combat strength for fleets of more than 3 ships |
| Bad Odds | **Scar Tissue** | Fleets with 20% hull damage or worse earn 20% more bounty from patrols and hunts. +20% combat strength for fleets with 20% hull damage or worse. Your ships never repair below 25% hull damage |
| Victor’s Share | **Cash Only** | Pirate groups pay 25% more bounty. Beaten pirate groups and leaders drop no goods, Shiftglass or hulls |
| Victor’s Share | **Take It All** | Beaten pirate groups and leaders drop 50% more goods at a time. 5% chance that a beaten pirate group or leader leaves 1 Shiftglass. Patrols regroup 40% slower after a fight |

## Simpler than their name

- **Second Name** pays more for leaders. It does not add one.
- **Weeds Grow Back** only counts strongholds taken while the skill is held.
- **Unbeaten** counts wins from when the first streak skill is taken.
- Bounties “up to 5 jumps from HQ” count ordinary 20 light-year jumps, not a fleet’s own range.
- Protection contracts take their pay from ordinary bounties, so bounty skills do not raise it.
- Site guardians keep the Explorer tree’s rules. Only combat strength counts there.

## Not proven

- The simulated player never takes cornerstones. They were played only in full builds, and One-Ship War not even there.
- A pure Mercenary in the simulation hardly escorts convoys or raids. Those skills are tested, not balanced.
- Two or three strongholds fall in 72 hours, too few to judge stronghold skills one by one.

## Notable skills

### Hard Miles

| Cluster | Skill | What it does |
|---|---|---|
| Kicking the nest | Hornets | Beaten pirate groups are replaced 15% sooner. Patrols regroup 3% faster after a fight |
| Kicking the nest | Run Them Down | 5% chance that a patrol needs no regrouping after a fight it wins |
| Out past the lights | Far Garrison | Patrols look for their next fight up to 6 jumps away instead of 5. Patrols regroup 5% faster after a fight |
| Out past the lights | Hazard Pay | Pirate groups in Dark space pay 8% more bounty. +2% combat strength for every fleet |
| Small change | Paid by the Head | Pirate groups pay 6% more bounty |
| The beat | No Loitering | 5% chance that a patrol needs no regrouping after a fight it wins |
| The beat | Second Shift | Patrols regroup 6% faster after a fight |
| The beat | Street Price | Pirate groups pay 8% more bounty |
| Wider rounds | Next Valley | Fleets on patrol fly 15% faster. Patrols regroup 4% faster after a fight |
| Winning runs | Fresh Meat | Beaten pirate groups are replaced 15% sooner. Pirate groups pay 3% more bounty |
| Winning runs | Full Magazines | Patrols regroup 5% faster after a fight. +1% combat strength for every fleet |
| Winning runs | Unbeaten | Each patrol fight or hunt a fleet wins in a row adds 0.5% to the bounty of the next, up to 20 fights |

### Cold Trail

| Cluster | Skill | What it does |
|---|---|---|
| Bounty board | Early Bird | Pirate groups pay 6% more bounty. Fleets hunting a named leader fly 10% faster |
| Bounty board | Local Legend | Each named leader beaten in the last 24 hours, up to 5, adds 1% to what pirate groups pay. Named leaders pay 15% more bounty |
| Most wanted | Dead Centre | +7% combat strength for every fleet |
| Most wanted | Loose Tongues | 1 more named leader roams each region |
| Most wanted | Price on Their Head | Named leaders pay 45% more bounty. Pirate groups pay 5% more bounty |
| Most wanted | Talk of the Docks | Each named leader beaten in the last 24 hours, up to 5, adds 1.2% to what pirate groups pay |
| Most wanted | Trophy Hall | Named leaders carry 100% more goods. Every named leader also carries 2 Shiftglass. Pirate groups pay 1.5% more bounty |
| Taking trophies | Captured Ledger | Named leaders pay 25% more bounty. Each named leader beaten in the last 24 hours, up to 5, adds 0.6% to what pirate groups pay |
| Taking trophies | Fear Goes Ahead | Each named leader beaten in the last 24 hours, up to 5, adds 1.2% to what pirate groups pay |
| Taking trophies | Hollow Throne | Every named leader also carries 3 Shiftglass |
| Taking trophies | Second Name | Named leaders pay 30% more bounty. Each named leader beaten in the last 24 hours, up to 5, adds 0.5% to what pirate groups pay |
| Taking trophies | Taxidermy | Named leaders carry 150% more goods. Pirate groups pay 3% more bounty |
| The chase | Cornered | Named leaders are 15% weaker, for the same bounty. +3% combat strength for every fleet |
| The chase | Cut Off | 5% chance that a patrol needs no regrouping after a fight it wins |
| The chase | No Rest for Them | Fleets hunting a named leader fly 40% faster. Each named leader beaten in the last 24 hours, up to 5, adds 0.6% to what pirate groups pay |
| The chase | Side Work | Pirate groups pay 5% more bounty |
| Warm-up | Big Fish First | Pirate groups of strength 100 or more pay 8% more bounty. +2% combat strength for every fleet |
| Worthy enemies | Know Your Enemy | Named leaders are 20% weaker, for the same bounty. Named leaders pay 15% more bounty |

### Hired Shields

| Cluster | Skill | What it does |
|---|---|---|
| More clients | Firm Handshake | New protection contracts ask for 20% less combat rating. Finishing a protection contract pays 4 hours’ pay on top instead of 3 |
| More clients | Waiting Room | 1 more protection contract on offer at a time in each area. New protection contracts pay 10% more |
| Own Street | Not in This Town | Pirate groups up to 5 jumps from HQ pay 6.5% more bounty |
| Riding along | Hidden Guns | Pirates your escorts and belt guards beat pay 100% more bounty. +4% combat strength for every fleet |
| Riding along | Toll Road | Convoys you escort pay 40% more. Pirate groups up to 5 jumps from HQ pay 6% more bounty |
| Short contracts | Off by Noon | New protection contracts take 15% fewer hours for the same pay in all. Patrols regroup 4% faster up to 5 jumps from HQ |
| Short contracts | Own Backyard | Patrols regroup 6.5% faster up to 5 jumps from HQ |
| Standing guard | Neighbourhood Watch | Pirate groups up to 5 jumps from HQ pay 8% more bounty |
| Standing guard | Retainer | New protection contracts pay 17% more |
| Trouble at the gate | Double Watch | Fleets on a protection contract earn 50% more bounty from the pirates they beat there. New protection contracts pay 8% more |
| Trouble at the gate | Loyal Garrison | Finishing a protection contract pays 4.5 hours’ pay on top instead of 3. +3% combat strength for every fleet |

### Broken Gates

| Cluster | Skill | What it does |
|---|---|---|
| Final assault | Over the Top | Fleets do 20% more damage to strongholds each round. Fleets pull back from an assault at 60% hull damage instead of 50% |
| Holding on | Engineers | Fleets do 15% more damage to strongholds each round. Fleets that pulled back from an assault repair 40% faster |
| Holding on | To the Last Plank | Fleets pull back from an assault at 65% hull damage instead of 50%. Assaults do 10% less hull damage to your fleets |
| Marching up | Field Forge | Fleets that pulled back from an assault repair 60% faster. Patrols regroup 6% faster after a fight |
| Marching up | Punch Above | Patrols, hunts, escorts and belt guards fight pirates when 11% stronger, instead of 15%. Pirate groups of strength 100 or more pay 6% more bounty |
| Outworks | Brick by Brick | Damage done to a stronghold pays 300 mk a point. +2% combat strength for every fleet |
| Outworks | Dug In | Assaults do 25% less hull damage to your fleets. Pirate groups pay 5% more bounty |
| Outworks | Heavyweights | Pirate groups of strength 100 or more pay 12% more bounty. +2% combat strength for every fleet |
| Sacking | Governor’s Ransom | Strongholds pay 35% more marks for each stage and for taking them. Pirate groups of strength 100 or more pay 6% more bounty |
| Sacking | Open Vaults | Taken strongholds give 100% more Shiftglass and research cores |
| Siege train | Battering Ram | Fleets do 25% more damage to strongholds each round. +3% combat strength for every fleet |
| Siege train | Big Game | Pirate groups of strength 100 or more pay 6% more bounty. Pirate groups pay 5.5% more bounty. +2% combat strength for every fleet |
| Siege train | Heavy Ordnance | +6% combat strength for every fleet |
| Siege train | Keys to the Vault | Strongholds pay 30% more marks for each stage and for taking them. Pirate groups pay 4% more bounty |

### Bad Odds

| Cluster | Skill | What it does |
|---|---|---|
| Against the wall | Giant Killer | Pirates stronger than the fleet that beats them on a patrol or hunt pay 40% more bounty. Patrols, hunts, escorts and belt guards fight pirates when 10% stronger, instead of 15% |
| Against the wall | Slip Away | Patrols of up to 3 ships regroup 18% faster after a fight |
| Bleeding | Adrenaline | +15% combat strength for fleets with 20% hull damage or worse. Hull damage weakens your ships 20% less |
| Bleeding | Danger Wage | Fleets with 20% hull damage or worse earn 15% more bounty from patrols and hunts. Pirate groups pay 2% more bounty |
| Crew of few | Double Shares | Fleets of up to 3 ships earn 15% more bounty from patrols and hunts |
| Crew of few | Old Comrades | +15% combat strength for fleets of up to 3 ships |
| First blood | Clean Knockout | +6% combat strength for every fleet. Patrols, hunts, raids and ambushes do 15% less hull damage to your ships. Pirate groups pay 3.5% more bounty |
| First blood | Hit and Run | Patrols of up to 3 ships regroup 12% faster after a fight. Fleets of up to 3 ships fly 10% faster |
| Scrappers | Punching Up | Patrols, hunts, escorts and belt guards fight pirates when 11% stronger, instead of 15%. +8% combat strength for fleets of up to 3 ships. Pirate groups pay 4% more bounty |
| Small and mean | Bravado | Patrols, hunts, escorts and belt guards fight pirates when 9% stronger, instead of 15%. Pirate groups pay 9% more bounty |
| Small and mean | Fewer Shares | Fleets of up to 3 ships earn 25% more bounty from patrols and hunts |
| Small and mean | Knife Fight | +12% combat strength for fleets of up to 3 ships. Fleets of up to 3 ships earn 5% more bounty from patrols and hunts |
| Small and mean | Nothing to Lose | Fleets with 20% hull damage or worse earn 15% more bounty from patrols and hunts. Hull damage weakens your ships 30% less. +3% combat strength for every fleet. Pirate groups pay 5% more bounty |

### Victor’s Share

| Cluster | Skill | What it does |
|---|---|---|
| Back alley sales | Fence | Everything you sell at stations brings 6% more. Beaten pirate groups and leaders drop goods 5% more often. Pirate groups pay 2% more bounty |
| Back alley sales | Honour Among Thieves | Everything you sell at stations brings 5% more. Pirate groups pay 4% more bounty |
| Back alley sales | Warm Goods | Beaten pirate groups and leaders drop 8% more goods at a time. Beaten pirate groups and leaders drop goods 10% more often. Pirate groups pay 2% more bounty |
| Boarding | Struck Colours | 3.5% chance that a beaten pirate group or leader leaves a Frigate hull to fly or sell. +1% combat strength for every fleet. Pirate groups pay 2% more bounty |
| Clean money | Payday | Pirate groups pay 9% more bounty |
| Picking over wrecks | Dark Glitter | 3.5% chance that a beaten pirate group or leader leaves 1 Shiftglass |
| Picking over wrecks | Heavy Sacks | Beaten pirate groups and leaders drop 25% more goods at a time. Pirate groups pay 3.5% more bounty |
| Picking over wrecks | Prize Crew | 3.5% chance that a beaten pirate group or leader leaves a Frigate hull to fly or sell |
| Picking over wrecks | Strip the Wreck | Beaten pirate groups and leaders drop goods 25% more often. Beaten pirate groups and leaders drop 10% more goods at a time. Pirate groups pay 3.5% more bounty |
| Rare finds | Black Sand | 3% chance that a beaten pirate group or leader leaves 1 Shiftglass |
| Rare finds | Magpie | Beaten pirate groups and leaders drop goods 10% more often. 0.5% chance that a beaten pirate group or leader leaves 1 Shiftglass |
| Rare finds | Sealed Hold | Every named leader also carries 3 Shiftglass. 1.5% chance that a beaten pirate group or leader leaves 1 Shiftglass |
| Rare finds | Sunken Chest | Beaten pirate groups and leaders drop 12% more goods at a time |
| Salvage crews | Bone Yard | Beaten pirate groups and leaders drop goods 8% more often. Beaten pirate groups and leaders drop 6% more goods at a time |
| Salvage crews | Quick Getaway | Patrols regroup 5% faster after a fight |
| Salvage crews | Whole Hulls | 3.5% chance that a beaten pirate group or leader leaves a Frigate hull to fly or sell |
