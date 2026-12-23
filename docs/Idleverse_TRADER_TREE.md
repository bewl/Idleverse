# Trader Skill Tree

> **Status:** Built. Corporation skills are gone: what they opened is now bought as [licences](Idleverse_SYSTEM_BLUEPRINTS.md).
> **Last updated:** 23 December 2026
> **Code:** `trader.ts`, `trader.keys.ts`, `traderRules.ts` and `trader.test.ts` in `src/game/tree`

The rules all four trees share (100 points, every node costs 1, at most 3 cornerstones, free moving of points) are in [Idleverse_EXPLORER_TREE.md](Idleverse_EXPLORER_TREE.md). This tree has 417 nodes: 298 skills, 84 notable skills, 15 cornerstones and 20 travel nodes. How it is drawn is in the tree section of [Idleverse_SYSTEM_BLUEPRINTS.md](Idleverse_SYSTEM_BLUEPRINTS.md).

## Regions

| Region | How it plays |
|---|---|
| Short Hops | Many quick routes of up to 30 light-years; paused ones restart sooner; more routes |
| Danger Money | Few long routes of 35 light-years or more, or into Dim and Dark space, with guards and cover for lost cargo |
| Trading Floor | Working the markets: deeper stocks, small towns, market events, NPC rivals, posts, couriers |
| On Time | Routes left unchanged for long; supply contracts taken and filled fast |
| Good Name | Selling where they are liked, earning standing and influence, keeping trading partners |
| Deep Pockets | Costly goods, borrowing on purpose, or idle marks that earns interest |

## How skills change a run

Bonuses go on the profit of a run, never on its price. A run earns about 5% of what its cargo costs, so 1% on the price would be 20% on the profit. Together the bonuses of one run count in full up to 50%, and a fifth beyond that. What a skill takes away counts in full. The screen says so under each list of effects that has such a bonus.


## Points

| Work | Experience |
|---|---|
| Trade profit | 0.0019 for each mark, less as the total grows: at 18M earned, another mark is worth half the first |
| Loan repaid | 400 |
| Supply contract filled | 200 |
| One more trading partner at once | 1,500 |

| After | Goal | Short Hops | Good Name |
|---|---|---|---|
| 1 hour | 100–250 | 99 | 99 |
| 8 hours | 4,500 | 6,700 | 6,500 |
| 24 hours | 20,000 | 24,700 | 24,100 |
| 48 hours | 42,000 | 43,700 | 43,900 |
| 72 hours | 62,000 | 59,000 | 59,600 |
| 1 week | 100,000 | 97,100 | 97,400 |
| 2 weeks | 145,000 | 138,000 (22 points spent) | 138,700 (23 points spent) |

The first day runs ahead of the goal. Trade profit grows 65 times from hour 1 to hour 8, so one curve cannot meet both ends.

## Balance

Net worth after 72 hours, average of 2 runs founded on different days, luck 1. Points went to the nearest notable skills of one region and no cornerstone was taken. 12 to 13 points were spent.

| Region | Worth at 72 h | Against no skills |
|---|---|---|
| No skills | 50.3M |  |
| Short Hops | 62.8M | +25% |
| Danger Money | 60.2M | +20% |
| Trading Floor | 62.6M | +24% |
| On Time | 59.9M | +19% |
| Good Name | 59.4M | +18% |
| Deep Pockets | 62.0M | +23% |


### Full builds

A script filled 71 to 95 points with two or three cornerstones and the notable skills of two regions, on a one-week-old corporation. The simulated player carried on for three days. One run each, so read them as a rough size.

| Build | Income against no skills |
|---|---|
| Short routes: Never Far, Spinning Plates, Cornered Market | 2.4× |
| Long routes: One Big Score, Nothing Ventured, Cornered Market | 2.1× |
| Well liked: Family Crest, Inner Circle, One Big Score | 1.5× |

### What was changed to get there

| Change | Reason |
|---|---|
| After the redesign: small skills in Short Hops and Danger Money raised by 70%, and seven of their notable skills raised | The new layout puts other skills near each start, and these two regions fell behind |
| Danger Money’s long-run bonuses raised, then lowered | +13.6% at first, then +31.5% because the player moved to long routes altogether |
| Hub Rates, Small Counters and Crowd Them Out raised | Trading Floor was at +17.9% and its first day behind no skills |
| Corner Shop and Same Again raised a little; House Guest and Warm Welcome lowered a little | To keep Short Hops and Good Name level |
| Interest in Deep Pockets more than doubled | It was under 2% of the income after 72 hours |
| Bonuses on a run count in full only up to 50%; limits on market depth | 100 points of plain bonuses added up to an estimated 8 to 13 times the income |
| Hundred Errands takes 40% of the profit for 2 more routes | Three more routes were worth about +74% |
| Open House takes 10% of partners’ pay, not 30%, and asks for 20% more goods | Ten partners paid less than the best five |

## Cornerstones

| Region | Cornerstone | What it does |
|---|---|---|
| Short Hops | **Hundred Errands** | 2 more trade routes at once. Trade runs make 40% less profit |
| Short Hops | **Never Far** | Runs between systems up to 30 light-years apart make 30% more profit. Runs between systems 35 light-years or more apart make 60% less profit |
| Short Hops | **Spinning Plates** | Each trade route running beyond the first adds 8% to the profit of every run, up to 6 routes. Trade runs make 15% less profit |
| Danger Money | **Nothing Ventured** | Runs that start or end in Dim or Dark space make 45% more profit. Pirates take 50% more cargo when they get through |
| Danger Money | **One Big Score** | With no more than 2 trade routes running, runs make 70% more profit. Every market makes, uses and stocks 10% less of every good |
| Trading Floor | **Cornered Market** | Every market makes, uses and stocks 25% more of every good. Trade runs make 8% less profit |
| Trading Floor | **Crisis Trade** | Runs that help relieve a market event make 60% more profit. Trade runs make 10% less profit |
| Trading Floor | **Off the Main Street** | Town and outpost markets make, use and stock 40% more of every good. Runs that sell at a hub market make 30% less profit |
| On Time | **Booked Solid** | 4 more contracts at once. 3 more supply contracts on offer near HQ. Trade runs make 12% less profit |
| On Time | **Penalty Clause** | Supply contracts pay 50% more. New supply contracts give 50% less time |
| Good Name | **Family Crest** | Each 100 standing with the faction that holds the space a run sells in adds 6% to its profit, up to 1,000 standing. Trade runs make 12% less profit |
| Good Name | **Inner Circle** | Trading partners pay 100% more an hour. 3 fewer trading partners at once |
| Good Name | **Open House** | 5 more trading partners at once. Trading partners pay 10% less an hour. Trading partners ask for 20% more each day |
| Deep Pockets | **House of Cards** | While you owe the bank at least a quarter of what it would lend you in all, runs make 40% more profit. Trade runs make 12% less profit. Loan fees are 100% higher |
| Deep Pockets | **Old Money** | The bank pays 15% interest a day on up to 20,000,000 mk of what you hold. The bank lends 75% less of what your ships and stock are worth, counted from the usual 75%. Trade runs make 5% less profit |

## Simpler than their name

- The cluster **Good company** adds to the profit of guarded runs. Guards don’t fight better.
- The cluster **Wild prices** lets local prices move farther from the base price, both ways. It doesn’t add events.
- **Shortage Rates** and **Crisis Trade** pay for runs that move goods an event needs, on any end of it. They stop once the event is relieved.
- **Early Start** and **Easy Credit** open supply contracts and loans one rank sooner.

## Not proven

- The simulated player trades only in Lit space, has no post, partner or security wing by 72 hours, and never picks cornerstones. Risky runs, guards, posts, partners, escorts and first markets are covered by tests, not by playthroughs.
- Trading partners were compared by script at rank 5: the best five pay 499K an hour, Inner Circle’s two 563K, Open House’s ten 602K.

## Notable skills

### Short Hops

| Cluster | Skill | What it does |
|---|---|---|
| A crowded board | Busy Lanes | Each trade route running beyond the first adds 3% to the profit of every run, up to 6 routes |
| A crowded board | One More Route | 1 more trade route at once |
| A crowded board | Short List | Runs between systems up to 30 light-years apart make 10% more profit |
| Home streets | Every Hour | Trade routes that have finished 50 runs make 6% more profit. The shortest a jump can take, 45 seconds, is 8% shorter |
| Home streets | Neighbours | Runs between systems up to 30 light-years apart make 10% more profit |
| In circles | Many Baskets | Each trade route running beyond the first adds 3% to the profit of every run, up to 6 routes |
| In circles | Ring Route | Trade routes can make 2 more stops. Trade runs make 4% more profit |
| Never stuck | Back in Line | Trade routes paused for loss restart 50% sooner once their run looks healthy. Trade runs make 5% more profit |
| Quick turns | Engines Running | Haulers fly 10% faster. The shortest a jump can take, 45 seconds, is 8% shorter. Runs between systems up to 30 light-years apart make 6% more profit |
| Round the block | Back by Noon | Haulers fly 10% faster. Runs between systems up to 30 light-years apart make 4% more profit |
| Round the block | Corner Shop | Runs between systems up to 30 light-years apart make 10% more profit |
| Round the block | Same Again | Trade routes that have finished 50 runs make 12% more profit |

### Danger Money

| Cluster | Skill | What it does |
|---|---|---|
| Far markets | Hazard Rate | Runs that start or end in Dim or Dark space make 12% more profit. Runs between systems 35 light-years or more apart make 4% more profit |
| Far markets | Overnight Freight | Haulers fly 8% faster. Runs between systems 35 light-years or more apart make 6% more profit |
| Far markets | Precious Few | With no more than 2 trade routes running, runs make 12% more profit |
| Far markets | Worth the Trip | Runs between systems 35 light-years or more apart make 10% more profit |
| Far markets | Written Off | You get back 30% of what trade cargo taken by pirates had cost. Runs between systems 35 light-years or more apart make 7% more profit |
| Few and heavy | Distant Shelves | Runs between systems 35 light-years or more apart make 10% more profit |
| Few and heavy | Overloaded | Holds of haulers and mining ships are 25% bigger. Haulers fly 5% slower |
| Few and heavy | Straight Line | Haulers fly 12% faster |
| Few and heavy | Two Is Plenty | With no more than 2 trade routes running, runs make 12% more profit |
| Good company | Follow the Lights | NPC convoys pay your escorted routes 40% more. Runs between systems 35 light-years or more apart make 5% more profit |
| Good company | Safe Hands | Runs flown with a security wing make 12% more profit. Runs between systems 35 light-years or more apart make 5% more profit |
| Paid either way | Full Cover | You get back 35% of what trade cargo taken by pirates had cost. Runs between systems 35 light-years or more apart make 10% more profit |
| Past the line | No Questions | Runs that start or end in Dim or Dark space make 15% more profit. Pirates ambush and raid your fleets 10% less often |
| Where nobody goes | First Through | Markets you chart first stay free of NPC traders 50% longer. A fleet reaching a new system also charts the nearest uncharted system one jump away |
| Where nobody goes | Frontier Stores | Runs that start or end in Dim or Dark space make 10% more profit. Runs between systems 35 light-years or more apart make 4% more profit |
| Where nobody goes | Hidden Hold | Pirates take 25% less cargo when they get through |
| Where nobody goes | Last Station | Runs between systems 35 light-years or more apart make 8% more profit |
| Where nobody goes | Running the Gap | Jumps into Dim and Dark space are 12% faster. Pirates ambush and raid your fleets 8% less often |

### Trading Floor

| Cluster | Skill | What it does |
|---|---|---|
| Ahead of the news | Emergency Stock | Market events take 25% fewer units to relieve. Relieving a market event pays 50% more |
| Ahead of the news | First on the Scene | Runs that help relieve a market event make 25% more profit. Market Intelligence and posts see market events 6 hours earlier |
| Elbow room | Crowd Them Out | NPC traders you compete with leave a route 40% faster. NPC traders you pushed out stay away 50% longer. Trade runs make 6% more profit |
| Loud and early | Bulk Buyer | Every market makes, uses and stocks 8% more of every good |
| Loud and early | Hub Rates | Runs that sell at a hub market make 10% more profit |
| Own counters | Door to Door | Couriers charge 40% less. +5% marks for goods sold by hand or from HQ stock |
| Own counters | House Brand | Your posts deepen their market 50% more. Anchoring, upgrading and repairing posts costs 15% fewer marks. Trade runs make 3% more profit |
| Small towns | Country Stores | Town and outpost markets make, use and stock 12% more of every good |
| Small towns | Small Counters | Runs that buy or sell at a town or outpost market make 10% more profit |
| Wild prices | Boom and Bust | Local prices can move 8% of the base price farther from it. Every market makes, uses and stocks 4% more of every good |
| Wild prices | Crowd Pleaser | Every market makes, uses and stocks 7% more of every good |

### On Time

| Cluster | Skill | What it does |
|---|---|---|
| Bigger orders | Wholesale | New supply contracts ask for 30% more goods. New supply contracts give 10% more time |
| Heavy orders | Busy Season | Each supply contract you have open adds 3% to the profit of every run, up to 6 contracts |
| Heavy orders | Two Trips | New supply contracts ask for 20% more goods. Holds of haulers and mining ships are 10% bigger |
| More on the board | Fourth Offer | 1 more supply contract on offer near HQ. 1 more contract at once |
| More on the board | Local Favourite | Work in a region earns 25% more influence. Supply contracts pay 6% more. Trade runs make 3% more profit |
| Promises kept | Ahead of Time | Supply contracts filled in the first half of their time pay 15% on top. Haulers fly 5% faster |
| Promises kept | Early Start | Supply contracts are offered to you from Trader rank 2. Trade runs make 4% more profit |
| Promises kept | Signed and Sealed | Supply contracts pay 10% more. Trade runs make 3% more profit |
| Promises kept | Standing Order | Trade routes that have finished 50 runs make 10% more profit |
| Regular rounds | By the Clock | Haulers fly 10% faster. Trade routes paused for loss restart 20% sooner once their run looks healthy |
| Regular rounds | Old Route | Trade routes that have finished 50 runs make 8% more profit |
| Regular rounds | Order Book | Each supply contract you have open adds 2% to the profit of every run, up to 6 contracts. Trade routes that have finished 50 runs make 3% more profit |
| Rush jobs | Never Late | Trade routes that have finished 50 runs make 8% more profit. New supply contracts give 20% more time |
| Rush jobs | Same Day | Supply contracts filled in the first half of their time pay 30% on top |

### Good Name

| Cluster | Skill | What it does |
|---|---|---|
| Give and take | Cousins | Each trading partner that pays you adds 2% to the profit of every run |
| Give and take | Long Patience | Trading partners wait 3 more days without a full delivery before they leave. Trading partners ask for 15% less each day |
| Grand tour | Diplomatic Bag | Runs that sell in space of a faction with 100 or more standing toward you make 7% more profit. Couriers charge 20% less |
| Grand tour | Four More Stops | Trade routes can make 4 more stops. Runs that sell in space of a faction with 100 or more standing toward you make 4% more profit |
| Helping out | Not Forgotten | Relieving a market event earns 60% more standing. Market events take 15% fewer units to relieve. Runs that sell in space of a faction with 100 or more standing toward you make 4% more profit |
| Known around | Household Name | Each 100 standing with the faction that holds the space a run sells in adds 2.5% to its profit, up to 1,000 standing |
| Known around | Talk of the Town | Work in a region earns 30% more influence. Trade runs make 4% more profit |
| Seats at the table | Favourite Supplier | Trading partners pay 20% more an hour. Trading partners ask for 10% less each day |
| Seats at the table | Sixth Chair | 1 more trading partner at once. Trading partners pay 8% more an hour |
| Warm welcomes | House Guest | Runs that sell in space of a faction with 100 or more standing toward you make 7% more profit |
| Warm welcomes | Name Drop | You get to know NPC corporations 50% faster. Runs that sell in space of a faction with 100 or more standing toward you make 4% more profit |
| Warm welcomes | Standing Invitation | Each 100 standing with the faction that holds the space a run sells in adds 3% to its profit, up to 1,000 standing |
| Warm welcomes | Town Council | Work in a region earns 25% more influence. Runs that sell in space of a faction with 100 or more standing toward you make 3% more profit |

### Deep Pockets

| Cluster | Skill | What it does |
|---|---|---|
| Behind the vault door | Private Vault | The bank pays 5% interest a day on up to 20,000,000 mk of what you hold |
| Finer goods | Crown Jewels | Runs of goods worth 50,000 mk or more each make 10% more profit |
| Finer goods | Display Case | +8% marks for goods sold by hand or from HQ stock. Runs of goods worth 50,000 mk or more each make 4% more profit |
| Finer goods | Sealed Bids | Runs that sell at a hub market make 7% more profit |
| Good paper | Favoured Client | Loan fees are 35% lower. The bank lends 15% more of what your ships and stock are worth, counted from the usual 75%. While you owe the bank at least a quarter of what it would lend you in all, runs make 6% more profit |
| Money makes money | Borrowed Luck | While you owe the bank at least a quarter of what it would lend you in all, runs make 8% more profit |
| Money makes money | Easy Credit | The bank lends to you from Trader rank 1. Trade runs make 5% more profit |
| Money makes money | Fine Things | Runs of goods worth 50,000 mk or more each make 8% more profit |
| Money makes money | Idle Money | The bank pays 4% interest a day on up to 20,000,000 mk of what you hold |
| Owing everyone | Big Collateral | The bank lends 12% more of what your ships and stock are worth, counted from the usual 75%. While you owe the bank at least a quarter of what it would lend you in all, runs make 5% more profit |
| Owing everyone | Fourth Loan | 1 more loan at once. The bank lends 10% more of what your ships and stock are worth, counted from the usual 75% |
| Owing everyone | In the Red | While you owe the bank at least a quarter of what it would lend you in all, runs make 10% more profit |
| Owing everyone | Rolling Debt | Loan fees are 30% lower. While you owe the bank at least a quarter of what it would lend you in all, runs make 4% more profit |
| Rich and careful | Compound | The bank pays 4% interest a day on up to 20,000,000 mk of what you hold |
| Rich and careful | Safe Bet | You get back 30% of what trade cargo taken by pirates had cost. Trade routes paused for loss restart 30% sooner once their run looks healthy. Runs of goods worth 50,000 mk or more each make 3% more profit |
| Rich and careful | Silent Owner | Trade runs make 8% more profit |
