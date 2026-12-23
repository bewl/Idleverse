import type { TreeContent } from '@/game/tree/content.types';

/** <summary>The Explorer tree's skills, region by region.</summary> */
export const EXPLORER_TREE: TreeContent = {
  name: 'Explorer',
  color: '#5cb0ff',
  regions: [
    {
      name: 'Long Dark',
      travel: ['Stamina', { repair: 0.05 }],
      clusters: [
        {
          name: 'Endurance',
          steps: [['Veterans', { tripDamage: 0.025 }], ['Old Welds', { repair: 0.065 }]],
          notables: [['Field Repair', { tripRepair: 4, lootFresh: 0.05 }], ['Cannibalise', { combatRepair: 5 }], ['Thick Skin', { tripDamage: 0.06, tripDamageDeep: 0.06 }]],
        },
        {
          name: 'Streaks',
          steps: [['Streak', { tripStreak: 0.008 }], ['Rolling On', { tripLootDeep: 0.03 }], ['Good Run', { loot: 0.016 }]],
          notables: [['Momentum', { tripStreak: 0.03 }], ['Hot Hand', { tripStreak: 0.015, tripLootLast: 0.1 }], ['Deep Breath', { tripLootDeep: 0.12 }]],
          cornerstone: ['No Way Home', { tripStreak: 0.2, noTurnBack: 1 }],
        },
        {
          name: 'Between trips',
          steps: [['Fresh Paint', { lootFresh: 0.03 }], ['Turnaround', { repair: 0.08 }], ['Patch Crew', { repair: 0.05 }]],
          notables: [['Night Shift', { repair: 0.25, repairFly: 0.5, lootFresh: 0.12 }]],
        },
        {
          name: 'Reach',
          steps: [['Hidden Crate', { loot: 0.025 }], ['Long Legs', { speedNull: 0.03 }], ['Deep Water', { lootNull: 0.03 }]],
          notables: [['Far Horizon', { tripDepth: 1, surveyReach: 1, loot: 0.05 }]],
        },
        {
          name: 'Limits',
          steps: [['Cool Head', { tripDamageHurt: 0.03 }], ['Steady Nerves', { tripStrength: 0.025 }], ['Bruiser', { lootHurt: 0.03 }], ['Close Call', { tripDamage: 0.016 }]],
          notables: [['Second Wind', { turnBack: 6 }], ['Hard Lesson', { tripSearch: 0.3 }]],
          cornerstone: ['Hard Vacuum', { damageCap: 0.6, tripLoot: -0.4 }],
        },
        {
          name: 'Cargo',
          steps: [['Cargo Space', { tripLoot: 0.016 }], ['Deep Hold', { hold: 0.016 }], ['Strongbox', { tripIsk: 0.03 }], ['Core Rack', { tripCores: 0.03 }]],
          notables: [['False Bottom', { cargoLoss: 0.25 }], ['Deck Cargo', { tripLoot: 0.14, tripTime: -0.05 }]],
          cornerstone: ['Caravan', { tripLoot: 0.5, tripTime: -0.5 }],
        },
      ],
    },
    {
      name: 'Far Side',
      travel: ['Listening Post', { scan: 0.025 }],
      clusters: [
        {
          name: 'Holding doors',
          steps: [['Wedge', { doorLife: 0.08, scan: 0.016 }], ['Brace', { doorMass: 0.08, scan: 0.016 }], ['Thread', { tripDamage: 0.016, speedNull: 0.016 }]],
          notables: [['Keystone', { doorLife: 0.4, signals: 0.03 }], ['Wide Frame', { doorMass: 0.5, speedScan: 0.08 }], ['Doorkeeper', { turnWormhole: 0.3 }], ['Light Touch', { tripSmall: 0.12, lootSmall: 0.08 }], ['Needle', { tripDamage: 0.05, doorMass: 0.2 }]],
          cornerstone: ['Held Door', { doorLife: 4, doorMass: 4, turnWormhole: -0.5 }],
        },
        {
          name: 'Long expeditions',
          steps: [['Long Haul', { tripLootDeep: 0.03 }], ['Deep Start', { tripDamageFirst: 0.065 }]],
          notables: [['Seventh Door', { tripDepth: 1 }]],
          cornerstone: ['Unmoored', { tripSkip: 2, tripSkipPrice: 1, tripDamage: -0.25 }],
        },
        {
          name: 'Wormhole sense',
          steps: [['Wormhole Sense', { scanWormhole: 0.095 }], ['Keen Ear', { scan: 0.025 }]],
          notables: [['Thin Places', { doorsLow: 0.5, signalsLow: 0.1, loot: 0.05 }], ['The Hum', { scanWormhole: 0.4, scan: 0.12 }]],
        },
        {
          name: 'Supplies ahead',
          steps: [['Stockpile', { supplyCost: 0.025, loot: 0.012 }], ['Rations', { supplyCut: 0.025 }], ['Spares', { supplyLoot: 0.05, loot: 0.012 }]],
          notables: [['Third Crate', { supplyMax: 1, supplyCost: 0.1, loot: 0.08 }]],
        },
        {
          name: 'The way back',
          steps: [['Way Back', { tripBack: 0.016 }], ['Following Wind', { speed: 0.016 }], ['Loose Ends', { chainChance: 0.03 }], ['Safe Harbour', { repair: 0.05 }]],
          notables: [['Homing', { tripBack: 0.12 }], ['Breadcrumbs', { chainNear: 1 }], ['Old Friends', { chainLoot: 0.15 }], ['Harbour Lights', { repair: 0.2, tripBack: 0.05 }]],
        },
        {
          name: 'Unstable paths',
          steps: [['Shortcut', { speedNull: 0.025 }], ['Tremor', { turnWormhole: 0.03 }], ['Gamble', { lootNull: 0.025 }], ['Static', { signalsNull: 0.016 }]],
          notables: [['Rough Crossing', { tripDamage: 0.06 }], ['Fault Line', { turnWormhole: 0.25 }], ['Long Odds', { lootNull: 0.12 }], ['Storm Riding', { speedNull: 0.12 }], ['Edge of the Map', { signalsNull: 0.15 }]],
        },
      ],
    },
    {
      name: 'Ghost Light',
      travel: ['Quiet Engines', { speed: 0.01 }],
      clusters: [
        {
          name: 'Low profile',
          steps: [['Low Profile', { ambush: 0.03 }], ['Small Echo', { siteDamage: 0.02 }], ['Vanish', { cargoLoss: 0.04 }]],
          notables: [['Cold Hull', { ambush: 0.2 }], ['Dark Paint', { ambush: 0.1, cargoLoss: 0.15 }]],
          cornerstone: ['Ghost Fleet', { ghost: 1, ghostPrice: 1 }],
        },
        {
          name: 'Never noticed',
          steps: [['Unnoticed', { guard: 0.01 }], ['Soft Step', { scan: 0.015 }]],
          notables: [['Dead Air', { scanCombat: 0.3, ambush: 0.1 }], ['Nobody Home', { siteDamage: 0.15 }]],
        },
        {
          name: 'Fast exits',
          steps: [['Fast Exit', { align: 0.01 }], ['Quick Step', { speedScan: 0.02 }], ['Head Down', { ambush: 0.02 }]],
          notables: [['Hot Engines', { align: 0.08 }], ['Already Gone', { speedScan: 0.1 }]],
        },
        {
          name: 'Skipping sites',
          steps: [['Choosy', { scan: 0.01 }], ['Passing By', { speedScan: 0.02 }], ['Side Glance', { signals: 0.01 }]],
          notables: [['Long Way Round', { surveyReach: 1 }]],
        },
        {
          name: 'Speed',
          steps: [['Lean Burn', { speed: 0.01 }], ['Quick Trip', { tripTime: 0.01 }], ['Fast Hands', { speedScan: 0.02 }]],
          notables: [['Full Burn', { speed: 0.08 }], ['No Stops', { tripTime: 0.1 }]],
          cornerstone: ['Running Dark', { tripTime: 0.5, noCall: 1 }],
        },
        {
          name: 'Small fleets',
          steps: [['Small Crew', { lootSmall: 0.02 }], ['Nimble', { speedSmall: 0.02 }], ['Sharp Eyes', { scanSmall: 0.02 }]],
          notables: [['Three’s Company', { lootSmall: 0.12 }], ['Skeleton Crew', { scanSmall: 0.15 }]],
          cornerstone: ['Lone Wolf', { scanSolo: 1.5, lootSolo: 0.4, scanMany: -0.4 }],
        },
      ],
    },
    {
      name: 'Deep Seams',
      travel: ['Ground Sense', { lootOre: 0.03 }],
      clusters: [
        {
          name: 'Rich pockets',
          steps: [['Rich Pocket', { lootOre: 0.05 }], ['Steady Hand', { mining: 0.01, lootOre: 0.03 }], ['Lucky Strike', { turnOre: 0.02, signals: 0.005 }], ['Ore Sense', { scanOre: 0.04 }]],
          notables: [['Deep Pocket', { lootOre: 0.33 }], ['Second Vein', { turnOre: 0.25, signals: 0.05 }], ['Clean Cut', { mining: 0.06, lootOre: 0.12 }], ['Nose for It', { scanOre: 0.3, turnOre: 0.1 }]],
          cornerstone: ['Motherlode', { motherlode: 1, motherlodePrice: 1 }],
        },
        {
          name: 'New belts',
          steps: [['New Ground', { beltPool: 0.03 }], ['Young Rock', { beltRespawn: 0.03 }]],
          notables: [['Stake', { claimDays: 0.5, claimRich: 0.2, beltPool: 0.1 }]],
          cornerstone: ['Strip It Bare', { loot: 0.6, scan: -0.4, guard: -0.25 }],
        },
        {
          name: 'Quiet mining',
          steps: [['Quiet Cut', { ambush: 0.03 }], ['Low Hum', { mining: 0.01, lootOre: 0.02 }]],
          notables: [['Muffled Drills', { ambush: 0.2, speedScan: 0.06 }], ['Lookout', { cargoLoss: 0.2 }], ['Small Claim', { claimCost: 0.25, beltRespawn: 0.1 }]],
        },
        {
          name: 'Hauling',
          steps: [['Wider Hold', { hold: 0.01 }], ['Loading', { transfer: 0.02 }], ['Ahead', { haul: 0.015 }]],
          notables: [['Big Hold', { hold: 0.08, transfer: 0.1 }], ['Empty Return', { speedEmpty: 0.15, haul: 0.08 }]],
        },
        {
          name: 'Rare ore',
          steps: [['Rare Ore', { deepOre: 0.02 }], ['Odd Vein', { lootOre: 0.03 }], ['Hot Smelter', { refine: 0.005 }]],
          notables: [['Heavy Seam', { deepOre: 0.12 }], ['Far Quarry', { tripMorphite: 0.2 }]],
        },
        {
          name: 'Belt surveys',
          steps: [['Belt Survey', { beltPool: 0.02 }], ['Fresh Rock', { beltRespawn: 0.02 }], ['Rock Count', { scanOre: 0.03 }]],
          notables: [['Deep Core', { beltPool: 0.15 }], ['Surveyors', { claimMax: 1, signals: 0.05 }]],
        },
      ],
    },
    {
      name: 'Tomb Breakers',
      travel: ['Gun Crew', { rating: 0.016 }],
      clusters: [
        {
          name: 'Guard fights',
          steps: [['Guard Fight', { guard: 0.025 }], ['Close Quarters', { siteDamage: 0.03 }]],
          notables: [['Good Odds', { margin: 0.05, lootCombat: 0.06 }], ['First Blow', { guard: 0.08, lootCombat: 0.08 }], ['Breach', { rating: 0.06, loot: 0.05 }], ['Spoils', { lootCombat: 0.2 }]],
        },
        {
          name: 'Sealed tombs',
          steps: [['Sealed', { lootRelic: 0.05 }], ['Dust', { scanRelic: 0.065 }]],
          notables: [['Unsealed', { lootRelic: 0.2 }], ['Provenance', { relicIsk: 0.4 }]],
          cornerstone: ['Nothing Else Matters', { turnRelic: 2, lootOre: -1, lootData: -1 }],
        },
        {
          name: 'Finding ruins',
          steps: [['Dowser', { turnRelic: 0.03 }], ['Old Echo', { scanRelic: 0.065 }], ['Appraiser', { relicIsk: 0.065 }]],
          notables: [['Divining Rod', { turnRelic: 0.2, lootRelic: 0.12 }]],
        },
        {
          name: 'Breaking in',
          steps: [['Pry Bar', { lootRelic: 0.025 }], ['Lockpick', { lootData: 0.025 }], ['Quick Hands', { core: 0.016 }]],
          notables: [['Cracksman', { lootData: 0.15, scanData: 0.2 }], ['Inner Door', { core: 0.12, loot: 0.06 }]],
        },
        {
          name: 'Rematches',
          steps: [['Again', { retry: 0.05 }], ['Grit', { rating: 0.016 }], ['Payback', { lootCombat: 0.03 }]],
          notables: [['Round Two', { retry: 0.4 }], ['Old Grudge', { turnCombat: 0.2, lootCombat: 0.1 }]],
          cornerstone: ['Grave Debt', { lootRelic: 1, guardRelics: 1 }],
        },
        {
          name: 'Taking hits',
          steps: [['Plating', { siteDamage: 0.03 }], ['Bandage', { repair: 0.05 }], ['Sore Loser', { lootHurt: 0.03 }]],
          notables: [['Walk It Off', { lootHurt: 0.15, siteDamage: 0.08 }], ['Patch and Go', { combatRepair: 4 }]],
          cornerstone: ['Wake the Dead', { wake: 1, guard: -0.3 }],
        },
      ],
    },
    {
      name: 'Mapmakers',
      travel: ['Field Notes', { signals: 0.016 }],
      clusters: [
        {
          name: 'Star charts',
          steps: [['Star Chart', { chartPrice: 0.05 }], ['Straight Edge', { speedScan: 0.03 }], ['Map Light', { scan: 0.025 }], ['Prospector', { signals: 0.016 }]],
          notables: [['Fair Copy', { chartPrice: 0.25 }], ['Long Lens', { chartNear: 1 }], ['Promising Ground', { signals: 0.1 }], ['Folded Map', { speedScan: 0.1, scan: 0.05 }]],
          cornerstone: ['Known Space', { known: 1.5, knownPrice: 0.25 }],
        },
        {
          name: 'Whole-region charts',
          steps: [['Atlas Page', { chartPrice: 0.065 }], ['Margin Notes', { signals: 0.016 }]],
          notables: [['Atlas', { keptSignals: 1 }]],
          cornerstone: ['Open Book', { openBook: 1.4, openBookPrice: 1 }],
        },
        {
          name: 'Forecasts',
          steps: [['Forecast', { signals: 0.016 }], ['Clear Skies', { scan: 0.025 }], ['Hunch', { chainChance: 0.03 }]],
          notables: [['Fair Weather', { signalsHigh: 0.15, speedScan: 0.1, loot: 0.05 }]],
        },
        {
          name: 'Reading guards',
          steps: [['Guard Reader', { scanCombat: 0.065 }], ['Tell', { guard: 0.016 }], ['Forewarned', { siteDamage: 0.025 }]],
          notables: [['Headcount', { guard: 0.06, lootCombat: 0.12 }], ['Easy Marks', { signalsLow: 0.15, loot: 0.1 }], ['Full Report', { scanCombat: 0.3, lootCombat: 0.1 }]],
        },
        {
          name: 'Rare signals',
          steps: [['Rare Signal', { chainChance: 0.03 }], ['Faint Trace', { scan: 0.016 }], ['Old Trail', { chainLoot: 0.03 }]],
          notables: [['Whisper', { chainChance: 0.2 }], ['Third Thread', { chainMax: 1 }], ['Longer Story', { chainLong: 1 }], ['Last Page', { chainPay: 0.4 }]],
        },
        {
          name: 'Selling knowledge',
          steps: [['Broker', { chainPay: 0.05 }], ['Copyist', { chartPrice: 0.03 }], ['Informant', { news: 100 }]],
          notables: [['Headline', { news: 1500 }], ['Print Run', { chartPrice: 0.2 }], ['Data Market', { lootData: 0.12, turnData: 0.1 }]],
        },
      ],
    },
  ],
};
