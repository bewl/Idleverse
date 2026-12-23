import type { LicenceId } from '@/types/licence.types';

/** <summary>What a licence is filed under on the Licences screen.</summary> */
export type LicenceGroup = 'ships' | 'mining' | 'industry' | 'exploration' | 'combat' | 'trade';

/** <summary>One step of a licence: its price and what holding it opens.</summary> */
export interface LicenceStep {
  /** <summary>Marks, before any reduction.</summary> */
  price: number;
  /** <summary>What the step opens, as a short line for the player.</summary> */
  opens: string;
  /** <summary>Keys the step sets in the game state's unlocks.</summary> */
  unlocks?: readonly string[];
}

/** <summary>One licence a corporation can buy, step by step.</summary> */
export interface LicenceDefinition {
  id: LicenceId;
  name: string;
  group: LicenceGroup;
  steps: readonly LicenceStep[];
}

/** <summary>The headings of the Licences screen, in order.</summary> */
export const LICENCE_GROUPS: ReadonlyArray<readonly [LicenceGroup, string]> = [
  ['trade', 'Trade'],
  ['industry', 'Industry'],
  ['mining', 'Mining'],
  ['ships', 'Ships'],
  ['combat', 'Combat'],
  ['exploration', 'Exploration'],
];

/** <summary>The share taken off the price of licences that belong to a focus the corporation follows.</summary> */
export const FOCUS_LICENCE_DISCOUNT = 0.2;

/** <summary>Every licence, keyed by id.</summary> */
export const LICENCES: Readonly<Record<LicenceId, LicenceDefinition>> = {
  'broker-seat': { id: 'broker-seat', name: 'Broker seat', group: 'trade', steps: [
    { price: 5_000, opens: 'Ends the 10% broker fee on every sale' },
  ] },
  'trade-routes': { id: 'trade-routes', name: 'Trade routes', group: 'trade', steps: [
    { price: 15_000, opens: '1 trade route' },
    { price: 300_000, opens: '1 more trade route' },
    { price: 2_000_000, opens: '1 more trade route' },
  ] },
  'market-forecasts': { id: 'market-forecasts', name: 'Market forecasts', group: 'trade', steps: [
    { price: 20_000, opens: 'Market events 8 hours ahead, by region' },
    { price: 250_000, opens: 'Market events 12 hours ahead, by system' },
    { price: 1_000_000, opens: 'Market events 20 hours ahead, by system' },
  ] },
  'corporation-intel': { id: 'corporation-intel', name: 'Corporation intel', group: 'trade', steps: [
    { price: 20_000, opens: 'Size and trade of identified corporations' },
    { price: 80_000, opens: 'Their home and reach' },
    { price: 300_000, opens: 'When they leave a route and come back' },
    { price: 1_200_000, opens: 'Closer estimates, and their routes in uncharted space' },
    { price: 5_000_000, opens: 'Exact numbers, and the next route they open' },
  ] },
  posts: { id: 'posts', name: 'Posts', group: 'trade', steps: [
    { price: 100_000, opens: '1 post' },
    { price: 500_000, opens: '1 more post' },
    { price: 2_000_000, opens: '1 more post' },
    { price: 6_000_000, opens: '1 more post' },
    { price: 15_000_000, opens: '1 more post' },
  ] },
  factory: { id: 'factory', name: 'Factory', group: 'industry', steps: [
    { price: 5_000, opens: 'The factory at HQ', unlocks: ['system-manufacturing'] },
  ] },
  refinery: { id: 'refinery', name: 'Refinery', group: 'industry', steps: [
    { price: 5_000, opens: 'The refinery at HQ', unlocks: ['system-reprocessing'] },
  ] },
  electronics: { id: 'electronics', name: 'Electronics', group: 'industry', steps: [
    { price: 20_000, opens: 'Building Sensor Clusters, Shield Emitters, Reactor Lattices and Targeting Buses' },
  ] },
  'blueprint-lab': { id: 'blueprint-lab', name: 'Blueprint lab', group: 'industry', steps: [
    { price: 10_000, opens: 'Blueprint research and copies' },
    { price: 500_000, opens: '1 more lab job at once' },
    { price: 3_000_000, opens: '1 more lab job at once' },
  ] },
  'tech-parts': { id: 'tech-parts', name: 'Advanced parts', group: 'industry', steps: [
    { price: 1_200_000, opens: 'Building Advanced Hull Plates, Thruster Nodes and Condenser Coils' },
    { price: 8_000_000, opens: 'Building Outpost Cores' },
  ] },
  'rich-ores': { id: 'rich-ores', name: 'Rich ores', group: 'mining', steps: [
    { price: 15_000, opens: 'Mining Silisite and Platonite' },
  ] },
  'lowsec-ores': { id: 'lowsec-ores', name: 'Dim space ores', group: 'mining', steps: [
    { price: 80_000, opens: 'Mining Darkstone and Hematite' },
    { price: 500_000, opens: 'Mining Ionite and Voidite' },
  ] },
  'nullsec-ores': { id: 'nullsec-ores', name: 'Dark space ores', group: 'mining', steps: [
    { price: 2_500_000, opens: 'Mining Brightspar' },
    { price: 8_000_000, opens: 'Mining Anvilstone' },
  ] },
  frigates: { id: 'frigates', name: 'Frigates', group: 'ships', steps: [
    { price: 5_000, opens: 'Building and deploying Frigates', unlocks: ['recipe-ship-frigate'] },
    { price: 1_500_000, opens: 'Building and deploying Assault Frigates and Covert Ops' },
  ] },
  haulers: { id: 'haulers', name: 'Haulers', group: 'ships', steps: [
    { price: 8_000, opens: 'Building and deploying Haulers', unlocks: ['recipe-ship-hauler'] },
  ] },
  'mining-frigates': { id: 'mining-frigates', name: 'Mining frigates', group: 'ships', steps: [
    { price: 60_000, opens: 'Building and deploying Mining Frigates', unlocks: ['recipe-ship-mining-frigate'] },
  ] },
  destroyers: { id: 'destroyers', name: 'Destroyers', group: 'ships', steps: [
    { price: 60_000, opens: 'Building and deploying Destroyers', unlocks: ['recipe-ship-destroyer'] },
    { price: 3_000_000, opens: 'Building and deploying Command Destroyers' },
  ] },
  cruisers: { id: 'cruisers', name: 'Cruisers', group: 'ships', steps: [
    { price: 400_000, opens: 'Building and deploying Cruisers', unlocks: ['recipe-ship-cruiser'] },
  ] },
  exhumers: { id: 'exhumers', name: 'Exhumers', group: 'ships', steps: [
    { price: 6_000_000, opens: 'Building and deploying Exhumers' },
  ] },
  patrol: { id: 'patrol', name: 'Patrols', group: 'combat', steps: [
    { price: 5_000, opens: 'Patrols and hunts for pirate leaders' },
  ] },
  raid: { id: 'raid', name: 'Raids', group: 'combat', steps: [
    { price: 10_000, opens: 'Raids on a chosen pirate group', unlocks: ['combat-raid'] },
  ] },
  scanning: { id: 'scanning', name: 'Scanning', group: 'exploration', steps: [
    { price: 5_000, opens: 'Scanning systems for hidden signals', unlocks: ['system-exploration'] },
  ] },
  'data-sites': { id: 'data-sites', name: 'Archives', group: 'exploration', steps: [
    { price: 10_000, opens: 'Working archives', unlocks: ['loot-data-sites'] },
  ] },
  'relic-sites': { id: 'relic-sites', name: 'Ruins', group: 'exploration', steps: [
    { price: 15_000, opens: 'Working ruins', unlocks: ['loot-relic-sites'] },
  ] },
};

/** <summary>Every licence id, in the order of the definitions.</summary> */
export const LICENCE_IDS = Object.keys(LICENCES) as LicenceId[];
