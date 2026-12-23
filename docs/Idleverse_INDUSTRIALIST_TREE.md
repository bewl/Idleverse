# Industrialist Skill Tree

> **Status:** Built. Corporation skills are gone: what they opened is now bought as [licences](Idleverse_SYSTEM_BLUEPRINTS.md).
> **Last updated:** 23 December 2026
> **Code:** `industrialist.ts`, `industrialist.keys.ts`, `industrialistRules.ts` and `industrialist.test.ts` in `src/game/tree`

The rules all four trees share (100 points, every node costs 1, at most 3 cornerstones, free moving of points) are in [Idleverse_EXPLORER_TREE.md](Idleverse_EXPLORER_TREE.md). This tree has 399 nodes: 288 skills, 84 notable skills, 15 cornerstones and 12 travel nodes. How it is drawn is in the tree section of [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).

## Regions

| Region | How it plays |
|---|---|
| Red Dust | Mining at scale; the factory runs faster while ships mine |
| White Heat | A busy refinery: inputs come back, by-products sell |
| Thousand Hands | Long runs of parts and modules |
| Clean Rooms | Research levels speed up their goods; Advanced and copies |
| Slipway | Ships, warship orders and own designs |
| Loading Dock | Orders, cheap inputs, selling, supply lines |


## Points

| Work | Experience |
|---|---|
| Finished factory work | 0.112 for each second of its base time |
| Bulk order delivered | 600 |
| Advanced order delivered | 350 |
| Own design sold | 200 |

The first 290,000 seconds of factory work count in full. After that each second counts less, down to a tenth. They are kept in the counter `factorySeconds`.

| After | Goal | All six regions |
|---|---|---|
| 1 hour | 100–250 | 250 |
| 8 hours | 4,500 | 4,700–6,300 |
| 24 hours | 20,000 | 16,400–19,100 |
| 48 hours | 42,000 | 33,900–39,700 |
| 72 hours | 62,000 | 51,300–58,600 |
| 1 week | 100,000 | 90,000–100,000 (three regions) |
| 2 weeks | 145,000 | 131,000–154,000 (three regions) |

Hours 24 to 72 are 5% to 20% under the goal. Raising them also raised two weeks, which is about right.

## Balance

Net worth after 72 hours, average of 2 runs founded on different days, luck 1. Points went to the nearest notable skills of one region and no cornerstone was taken. 11 to 13 points were spent.

| Region | Worth at 72 h | Against no skills |
|---|---|---|
| No skills | 58.1M |  |
| Red Dust | 70.6M | +22% |
| White Heat | 66.7M | +15% |
| Thousand Hands | 70.5M | +21% |
| Clean Rooms | 67.6M | +16% |
| Slipway | 71.7M | +23% |
| Loading Dock | 70.5M | +21% |


### Full builds

A script filled 71 to 95 points with two or three cornerstones and the notable skills of two regions, on a one-week-old corporation. The simulated player carried on for three days. One run each, so read them as a rough size.

| Build | Income against no skills |
|---|---|
| Factory floor: Run It Ragged, Twin Floors, Assembly Line | 2.3× |
| Ships: Shipwrights, Ships Only, One Perfect Ship | 1.6× |
| Refinery: Slow Pour, Melt It Down, Assembly Line | 1.2× |

### What was changed to get there

| Change | Reason |
|---|---|
| After the redesign: every small skill raised by 60%, and about twenty-five notable skills raised | The new layout has fewer small skills on the way, and five of the six regions gained only 12% to 17% |
| White Heat’s first skills speed up the factory while the refinery works and give back inputs; Red Dust’s do the same while ships mine | White Heat started at +3.5%, because mining and refining earn little by themselves |
| Research levels, Advanced speed and module speed raised in Clean Rooms | It started at +13.8% |
| Slipway’s first skills also speed up every line | Ships are rarely built in the first days |
| Cheaper inputs and better prices in Loading Dock lowered | It was the strongest at +27.8% |
| Factory, price and input skills halved in the outer clusters, most cornerstones lowered, limits added | Full builds earned up to 16 times as much |
| Goods bought at HQ earn nothing extra from selling skills | Buying ore and reselling it under Raw Deal would have been free marks |

## Cornerstones

| Region | Cornerstone | What it does |
|---|---|---|
| Red Dust | **Bottomless** | The belts you mine never run out. −35% ore from every belt |
| Red Dust | **Raw Deal** | Ore sold from HQ, except bought ore, fetches 100% more. −50% minerals from refining |
| Red Dust | **Strip the Hills** | +90% ore from every belt. Empty belts fill up again 60% slower |
| White Heat | **Melt It Down** | A finished job gives back 6% of its inputs. Every factory line works 8% slower |
| White Heat | **Slow Pour** | +40% minerals from refining. The refinery works 50% slower |
| Thousand Hands | **Assembly Line** | Jobs of 10 or more runs are built 20% faster. Jobs of fewer than 10 runs are built 40% slower |
| Thousand Hands | **Run It Ragged** | Every factory line works 25% faster. Parts sold from HQ, except bought ones, fetch 12% less. Modules sold from HQ, except bought ones, fetch 12% less |
| Thousand Hands | **Twin Floors** | 1 more factory line at HQ. Every factory line works 65% slower |
| Clean Rooms | **From Memory** | Advanced jobs are built from the original blueprint and need no copies. Advanced parts and ships are built 20% slower |
| Clean Rooms | **Ivory Tower** | Each research level of a blueprint makes its goods, and their Advanced version, 3% faster to build. Every factory line works 20% slower |
| Slipway | **One Perfect Ship** | While you have a single ship design, its ships sell for 40% more. You can have 7 fewer ship designs at once |
| Slipway | **Ships Only** | Ships sold from HQ, except bought ones, fetch 20% more. Parts sold from HQ, except bought ones, fetch 25% less. Modules sold from HQ, except bought ones, fetch 25% less |
| Slipway | **Shipwrights** | Ships are built 30% faster. Parts are built 20% slower. Modules are built 20% slower |
| Loading Dock | **Contract Work** | New bulk orders pay 18% more. New Advanced orders pay 18% more. New warship orders pay 18% more. Parts sold from HQ, except bought ones, fetch 20% less. Modules sold from HQ, except bought ones, fetch 20% less. Ships sold from HQ, except bought ones, fetch 20% less |
| Loading Dock | **Deadline** | Bulk, Advanced and warship orders filled in the first half of their time pay 15% more. New bulk, Advanced and warship orders give 60% less time |

## Simpler than their name

- “While any of your ships is mining” and “while the refinery is working” count the same for one ship or batch as for many.
- Returned inputs and extra goods come when a job finishes, not as a lower cost when it is queued.
- Goods bought at another station and hauled to HQ do earn the selling bonus.
- When goods are used, bought ones are treated as used last.

## Not proven

- The simulated player has one mining ship and never takes cornerstones. Big mining fleets, belt claims, cornerstones, supply lines, own designs and warship orders are covered by tests, not by playthroughs.
- Skills for all lines add up to far more than the 35% that counts. The screen says so when a skill would add nothing.
- The game already let a player with sale bonuses buy at HQ and resell at a profit. Cheaper inputs widen that by up to 4%.

## Notable skills

### Red Dust

| Cluster | Skill | What it does |
|---|---|---|
| Deep shafts | Black Seam | +25% ore from Dim and Dark space belts. While any of your ships is mining, factory lines work 1.5% faster |
| Deep shafts | Deed of Ground | New claims last 40% longer. Claims cost 25% less. +8% ore from every belt. While any of your ships is mining, factory lines work 3% faster. Minerals and parts you buy yourself cost 1% less |
| Home rock | Back Garden | Belts in your HQ’s system give 30% more ore. While any of your ships is mining, factory lines work 6% faster |
| Open cast | Red Horizon | Empty belts fill up again 40% faster. Belts hold 20% more ore. Parts sold from HQ, except bought ones, fetch 2% more |
| Open cast | Truck Road | Haulers fly 15% faster. While any of your ships is mining, factory lines work 5% faster. Parts sold from HQ, except bought ones, fetch 4% more |
| Open cast | Whole Crew | Fleets with 4 or more ships mining dig up 25% more ore. Holds of haulers and mining ships are 10% bigger. Jobs for parts make 2% more |
| Ore trains | Unit Train | Holds of haulers and mining ships are 20% bigger. While any of your ships is mining, factory lines work 7% faster. Minerals and parts you buy yourself cost 2% less. Modules sold from HQ, except bought ones, fetch 3% more |
| Pit head | Big Shovel | +20% ore from every belt. Holds of haulers and mining ships are 10% bigger |
| Pit head | Pit to Plate | Parts are built 8% faster. Ore sold from HQ, except bought ore, fetches 10% more |
| Pit head | Pit Whistle | While any of your ships is mining, factory lines work 7% faster |
| Stone trade | Spot Price | Ore sold from HQ, except bought ore, fetches 25% more |
| Stone trade | Stone Money | Ore sold from HQ, except bought ore, fetches 10% more. While any of your ships is mining, factory lines work 2% faster |

### White Heat

| Cluster | Skill | What it does |
|---|---|---|
| Alloys | Double Furnace | The refinery works 50% faster |
| Alloys | Good Steel | Parts are built 5% faster. Refining gives 10% more ferrite and silite |
| Alloys | Hard Currency | Minerals sold from HQ, except bought ones, fetch 20% more |
| Alloys | Mother Alloy | Jobs for parts make 2% more |
| Alloys | Rare Blend | Refining gives 15% more of every mineral but ferrite and silite. Every 100 ore refined also leaves 0.3 cindrium |
| First melt | Fine Mesh | Refining gives 12% more of every mineral but ferrite and silite. A finished job gives back 2% of its inputs |
| First melt | Full Roar | The refinery works 40% faster. While the refinery is working, factory lines work 7% faster. Modules sold from HQ, except bought ones, fetch 3% more |
| First melt | Hot Floor | While the refinery is working, factory lines work 16% faster. The refinery works 10% faster |
| First melt | Scrap Bins | A finished job gives back 3% of its inputs. Minerals and parts you buy yourself cost 2% less |
| First melt | Second Melt | A finished job gives back 5% of its inputs. Jobs for parts make 4% more. Jobs for modules make 4% more |
| Furnace watch | Never Cold | While the refinery is working, factory lines work 12% faster. The refinery works 20% faster |
| Ingots | Assay Mark | Minerals sold from HQ, except bought ones, fetch 15% more. Refining gives 8% more of every mineral but ferrite and silite |
| Offcuts | Cut Once | A finished job gives back 1.8% of its inputs |
| Offcuts | Good as New | A cancelled job gives back 80% of its inputs instead of 50%. A finished job gives back 0.8% of its inputs |
| Offcuts | Nothing Wasted | A finished job gives back 1.3% of its inputs. Jobs for parts make 0.8% more |
| Offcuts | Precious Dust | A finished Advanced job gives back 3% more of its inputs |
| Slag | Bright Residue | Every 1,000 ore refined also leaves 0.06 shiftglass. Refining gives 5% more of every mineral but ferrite and silite. While the refinery is working, factory lines work 6% faster |
| Slag | Gas Trap | Every 100 ore refined also leaves 0.8 cindrium. A finished job gives back 3% of its inputs |

### Thousand Hands

| Cluster | Skill | What it does |
|---|---|---|
| Conveyors | Batch Card | Jobs of 10 or more runs are built 6% faster |
| Conveyors | Metronome | Every factory line works 5% faster |
| Flat out | Push Through | Every factory line works 5% faster |
| Flat out | Rated Load | Jobs of 10 or more runs are built 4% faster. Jobs for modules make 1.5% more |
| Second floor | Buffer Stock | Jobs for parts make 1.5% more. A finished job gives back 0.8% of its inputs |
| Second floor | Floor Boss | Every factory line works 4% faster |
| Shifts | Three Shifts | Every factory line works 8% faster. Modules sold from HQ, except bought ones, fetch 2% more |
| Shop floor | Full Shift | Every factory line works 9% faster |
| Shop floor | Stamping Press | Jobs of 10 or more runs are built 10% faster. Parts are built 4% faster |
| Tooling | Bench Crew | Modules are built 14% faster. Every factory line works 3% faster |
| Tooling | Die Set | Parts are built 8% faster. Jobs for parts make 4% more |

### Clean Rooms

| Cluster | Skill | What it does |
|---|---|---|
| Copy room | Fast Press | Blueprints are copied 50% faster. Modules are built 10% faster |
| Copy room | Long Print | A blueprint copy can hold 15 runs instead of 10. A finished Advanced job gives back 3% more of its inputs |
| Drawing board | Clean Hands | Advanced parts and ships are built 15% faster |
| Drawing board | Fine Tolerances | A finished Advanced job gives back 5% more of its inputs. Jobs for Advanced parts and ships make 1% more |
| Drawing board | Thick Binder | A blueprint copy can hold 15 runs instead of 10. Blueprints are copied 20% faster |
| Drawing board | Working Model | Each research level of a blueprint makes its goods, and their Advanced version, 1.8% faster to build. Every factory line works 4% faster. Modules sold from HQ, except bought ones, fetch 2% more |
| Long study | Learn by Doing | Each research level of a blueprint makes its goods, and their Advanced version, 1.8% faster to build. Every factory line works 5% faster |
| Long study | Open Lab | 1 more blueprint in the lab at once. Blueprints are researched and copied 20% faster. Every factory line works 3% faster |
| Long study | Paper Trail | Each research level of a blueprint makes its jobs, and their Advanced version, give back 0.6% more of their inputs. Blueprints are researched and copied 10% faster |
| Module bench | Full Tray | Jobs for modules make 3% more |
| Module bench | Smart Modules | Modules are built 6% faster. Modules sold from HQ, except bought ones, fetch 2% more |
| Patents | House Standard | Each research level of a blueprint makes its goods, and their Advanced version, 0.8% faster to build |
| Thin air | Priority Client | New Advanced orders pay 3% more |
| Thin air | Zero Defects | Jobs for Advanced parts and ships make 3% more |

### Slipway

| Cluster | Skill | What it does |
|---|---|---|
| Fitting out | Fitted Out | Modules are built 12% faster. Every factory line works 6% faster. Jobs for modules make 2% more |
| Fitting out | Sea Trials | Every fleet flies 4% faster. Ships sold from HQ, except bought ones, fetch 6% more. Every factory line works 5% faster |
| Frigate row | Fast Hulls | Ships are built 8% faster |
| Frigate row | Yard Price | Ships sold from HQ, except bought ones, fetch 5% more |
| Keel yard | Drydock | A finished job gives back 3% of its inputs. Ships are built 5% faster |
| Keel yard | Hull Numbers | Every factory line works 7% faster |
| Keel yard | Launch Day | Ships sold from HQ, except bought ones, fetch 6% more. Every factory line works 6% faster |
| Keel yard | Welding Gang | Ships are built 15% faster. Parts are built 10% faster |
| Own designs | One More Thing | Ship designs can have 1 more trait. The extra parts for the traits of your ship designs cost 20% less |
| Own designs | Signature Line | Each trait adds 23% to the price of your ship designs instead of 18%. Every factory line works 1.5% faster |
| Showroom | Loyal Buyers | Each trait adds 23% to the price of your ship designs instead of 18%. Ships sold from HQ, except bought ones, fetch 3% more |
| Showroom | Waiting List | Ships sold from HQ, except bought ones, fetch 4% more. New Advanced orders pay 2% more |
| War yard | War Footing | New warship orders pay 12% more. Ships are built 6% faster. Every factory line works 6% faster. Modules sold from HQ, except bought ones, fetch 2% more |

### Loading Dock

| Cluster | Skill | What it does |
|---|---|---|
| Bidding | Best Bidder | New Advanced orders pay 3% more. New bulk orders pay 3% more |
| Buying well | Old Supplier | Minerals and parts you buy yourself cost 1.5% less. A finished job gives back 1% of its inputs |
| Order book | Bulk Discount | Minerals and parts you buy yourself cost 1.5% less |
| Order book | Good Address | Parts sold from HQ, except bought ones, fetch 2.5% more. Modules sold from HQ, except bought ones, fetch 2.5% more. Goods you have an open order for are built 5% faster |
| Order book | Hurry Up | Goods you have an open order for are built 12% faster |
| Order book | Long Order | New bulk orders ask for 30% more goods. New bulk orders pay 5% more |
| Paperwork | On the Nail | Bulk, Advanced and warship orders filled in the first half of their time pay 5% more |
| Paperwork | Trusted Name | New bulk orders pay 3% more. New Advanced orders pay 2% more |
| Paperwork | Two at Once | 3 more contracts open at once. 1 more bulk order on offer near HQ, and as many more Advanced orders |
| Paperwork | Word of Mouth | 2 more bulk orders on offer near HQ, and as many more Advanced orders |
| Supply roads | House Account | Minerals and parts you buy yourself cost 1% less. Parts sold from HQ, except bought ones, fetch 1% more |
| Supply roads | Long Route | Supply lines buy and sell up to 7 jumps from HQ instead of 5. One round of a supply line can be 4 hours of factory work instead of 3. Haulers fly 10% faster. Modules are built 8% faster |
| Supply roads | Regular Freight | Goods that your supply lines build are built 25% faster. Minerals and parts you buy yourself cost 1.5% less. Every factory line works 6% faster |
| The counter | Back Room | Minerals sold from HQ, except bought ones, fetch 15% more. Ore sold from HQ, except bought ore, fetches 15% more. Every factory line works 4% faster |
| The counter | Honest Price | Modules sold from HQ, except bought ones, fetch 6% more. Parts sold from HQ, except bought ones, fetch 4% more |
| The counter | Show Stock | Parts sold from HQ, except bought ones, fetch 7% more |
