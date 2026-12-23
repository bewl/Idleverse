import { always, define, either, pct, trim, type TreeNeed } from '@/game/tree/keyText';

const BULK: TreeNeed = { unlock: 'bulk' };
const TECH: TreeNeed = { unlock: 'tech' };
const DESIGNS: TreeNeed = { unlock: 'designs' };
const WARSHIPS: TreeNeed = { pair: 'warships' };
const LINE: TreeNeed = { pair: 'supply-line' };

/** <summary>What Industrialist skills can change besides the effects other trees already have, with the words that say exactly what an amount of it does.</summary> */
export const INDUSTRIALIST_KEYS = define({
  make: { topic: 'Factories', text: either('Every factory line works', 'faster', 'slower'), limit: 0.35, modifiers: ['manufacturing-speed'] },
  makeParts: { topic: 'Factories', text: either('Parts are built', 'faster', 'slower'), limit: 0.2 },
  makeModules: { topic: 'Factories', text: either('Modules are built', 'faster', 'slower'), limit: 0.2 },
  makeShips: { topic: 'Factories', text: either('Ships are built', 'faster', 'slower'), limit: 0.35 },
  makeTech: { topic: 'Factories', text: either('Advanced parts and ships are built', 'faster', 'slower'), limit: 0.2 },
  makeBig: { topic: 'Factories', text: either('Jobs of 10 or more runs are built', 'faster', 'slower'), limit: 0.25 },
  makeSmall: { topic: 'Factories', text: either('Jobs of fewer than 10 runs are built', 'faster', 'slower') },
  makeMining: { topic: 'Factories', text: either('While any of your ships is mining, factory lines work', 'faster', 'slower'), limit: 0.2 },
  makeRefining: { topic: 'Factories', text: either('While the refinery is working, factory lines work', 'faster', 'slower'), limit: 0.35 },
  makeOrdered: { topic: 'Factories', text: either('Goods you have an open order for are built', 'faster', 'slower'), limit: 0.3, needs: BULK },
  makeKnown: { topic: 'Factories', text: amount => `Each research level of a blueprint makes its goods, and their Advanced version, ${pct(amount)} faster to build`, limit: 0.04 },
  lines: { topic: 'Factories', text: amount => `${amount} more factory ${amount === 1 ? 'line' : 'lines'} at HQ`, limit: 1 },
  giveBack: { topic: 'Factories', text: amount => `A finished job gives back ${pct(amount)} of its inputs`, limit: 0.08 },
  giveBackTech: { topic: 'Factories', text: amount => `A finished Advanced job gives back ${pct(amount)} more of its inputs`, limit: 0.05 },
  giveBackKnown: { topic: 'Factories', text: amount => `Each research level of a blueprint makes its jobs, and their Advanced version, give back ${pct(amount)} more of their inputs`, limit: 0.005 },
  moreParts: { topic: 'Factories', text: amount => `Jobs for parts make ${pct(amount)} more`, limit: 0.04 },
  moreModules: { topic: 'Factories', text: amount => `Jobs for modules make ${pct(amount)} more`, limit: 0.04 },
  moreTech: { topic: 'Factories', text: amount => `Jobs for Advanced parts and ships make ${pct(amount)} more`, limit: 0.05 },
  refund: { topic: 'Factories', text: amount => `A cancelled job gives back ${trim(50 + amount * 100)}% of its inputs instead of 50%`, limit: 0.5 },

  refineSpeed: { topic: 'Ore and cargo', text: either('The refinery works', 'faster', 'slower') },
  refineCommon: { topic: 'Ore and cargo', text: either('Refining gives', 'more ferrite and silite', 'less ferrite and silite') },
  refineRare: { topic: 'Ore and cargo', text: either('Refining gives', 'more of every mineral but ferrite and silite', 'less of every mineral but ferrite and silite') },
  slagNoxium: { topic: 'Ore and cargo', text: amount => `Every 100 ore refined also leaves ${trim(amount)} cindrium` },
  slagMorphite: { topic: 'Ore and cargo', text: amount => `Every 1,000 ore refined also leaves ${trim(amount)} shiftglass` },
  mineMany: { topic: 'Ore and cargo', text: either('Fleets with 4 or more ships mining dig up', 'more ore', 'less ore') },
  mineHome: { topic: 'Ore and cargo', text: either('Belts in your HQ’s system give', 'more ore', 'less ore') },
  endless: { topic: 'Ore and cargo', text: always('The belts you mine never run out') },

  sellOre: { topic: 'Markets', text: either('Ore sold from HQ, except bought ore, fetches', 'more', 'less') },
  sellMinerals: { topic: 'Markets', text: either('Minerals sold from HQ, except bought ones, fetch', 'more', 'less') },
  sellParts: { topic: 'Markets', text: either('Parts sold from HQ, except bought ones, fetch', 'more', 'less'), limit: 0.08 },
  sellModules: { topic: 'Markets', text: either('Modules sold from HQ, except bought ones, fetch', 'more', 'less'), limit: 0.08 },
  sellShips: { topic: 'Markets', text: either('Ships sold from HQ, except bought ones, fetch', 'more', 'less'), limit: 0.3 },
  buyInputs: { topic: 'Markets', text: either('Minerals and parts you buy yourself cost', 'less', 'more'), limit: 0.04 },

  bulkPrice: { topic: 'Orders', text: either('New bulk orders pay', 'more', 'less'), limit: 0.25, needs: BULK },
  techPrice: { topic: 'Orders', text: either('New Advanced orders pay', 'more', 'less'), limit: 0.25, needs: TECH },
  warPrice: { topic: 'Orders', text: either('New warship orders pay', 'more', 'less'), limit: 0.35, needs: WARSHIPS },
  orderSize: { topic: 'Orders', text: either('New bulk orders ask for', 'more goods', 'fewer goods'), needs: BULK },
  orderMax: { topic: 'Orders', text: amount => `${amount} more ${amount === 1 ? 'contract' : 'contracts'} open at once`, needs: BULK },
  orderChoice: { topic: 'Orders', text: amount => `${amount} more bulk ${amount === 1 ? 'order' : 'orders'} on offer near HQ, and as many more Advanced orders`, needs: BULK },
  orderEarly: { topic: 'Orders', text: either('Bulk, Advanced and warship orders filled in the first half of their time pay', 'more', 'less'), limit: 0.2, needs: BULK },
  orderTime: { topic: 'Orders', text: either('New bulk, Advanced and warship orders give', 'more time', 'less time'), needs: BULK },

  labSpeed: { topic: 'Research and designs', text: either('Blueprints are researched and copied', 'faster', 'slower'), modifiers: ['blueprint-research-speed'] },
  labSlots: { topic: 'Research and designs', text: amount => `${amount} more ${amount === 1 ? 'blueprint' : 'blueprints'} in the lab at once` },
  copySpeed: { topic: 'Research and designs', text: either('Blueprints are copied', 'faster', 'slower') },
  copyRuns: { topic: 'Research and designs', text: amount => `A blueprint copy can hold ${trim(10 + amount)} runs instead of 10` },
  coreBack: { topic: 'Research and designs', text: amount => `Research gives back ${pct(amount)} of the research cores it uses`, limit: 1 },
  noCopies: { topic: 'Research and designs', text: always('Advanced jobs are built from the original blueprint and need no copies') },
  traitPrice: { topic: 'Research and designs', text: amount => `Each trait adds ${trim(18 + amount * 100)}% to the price of your ship designs instead of 18%`, limit: 0.17, needs: DESIGNS },
  traitCost: { topic: 'Research and designs', text: either('The extra parts for the traits of your ship designs cost', 'less', 'more'), limit: 0.8, needs: DESIGNS },
  designTraits: { topic: 'Research and designs', text: amount => `Ship designs can have ${amount} more ${amount === 1 ? 'trait' : 'traits'}`, limit: 1, needs: DESIGNS },
  designMax: { topic: 'Research and designs', text: amount => `You can have ${Math.abs(amount)} ${amount >= 0 ? 'more' : 'fewer'} ship designs at once`, needs: DESIGNS },
  soleDesign: { topic: 'Research and designs', text: either('While you have a single ship design, its ships sell for', 'more', 'less'), needs: DESIGNS },

  lineReach: { topic: 'Loans, supply and partners', text: amount => `Supply lines buy and sell up to ${trim(5 + amount)} jumps from HQ instead of 5`, needs: LINE },
  lineHours: { topic: 'Loans, supply and partners', text: amount => `One round of a supply line can be ${trim(3 + amount)} hours of factory work instead of 3`, needs: LINE },
  lineMake: { topic: 'Loans, supply and partners', text: either('Goods that your supply lines build are built', 'faster', 'slower'), limit: 0.4, needs: LINE },
});
