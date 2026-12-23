import type { FactionDefinition, FactionId } from '@/types/faction.types';

// ─── The four civilisations of the galaxy ─────────────────────────────────

export const FACTION_DEFINITIONS: Record<FactionId, FactionDefinition> = {
  /**
   * Beacon Authority — the keepers of the beacons.
   * Hold the Lit space around the galactic core.
   * They value order and trade, and charge for both.
   */
  concordat: {
    id: 'concordat',
    name: 'Beacon Authority',
    shortName: 'Authority',
    color: '#38bdf8',   // sky-400
    description:
      'Keeps the beacons lit and the lanes tracked. Its fees are high, and its space is quiet.',
    baseRep: 200,
    repMin: -1000,
    repMax: 1000,
    territoryBias: 0.22,   // core cluster
    aggression: 2,
  },

  /**
   * Veldris Commission — industrial mid-ring traders.
   * Hold the Dim space between the Lit core and the Dark fringe.
   * Pragmatic; they work with anyone for the right price.
   */
  veldris: {
    id: 'veldris',
    name: 'Veldris Commission',
    shortName: 'Commission',
    color: '#fb923c',   // orange-400
    description:
      'A loose coalition of mining guilds and merchant houses that carved out the ' +
      'mid-ring industrial corridor. The Commission sells loyalty to the highest bidder ' +
      'and operates the galaxy\'s most aggressive ore-processing networks.',
    baseRep: 50,
    repMin: -1000,
    repMax: 1000,
    territoryBias: 0.38,   // mid-ring
    aggression: 2,
  },

  /**
   * Blackglass Cartel — the crime network of outer Dark space.
   * Deep fringe systems. Dangerous, but rich in rare resources and contraband.
   * Player starts hostile (-300); trust must be earned through black-market runs.
   */
  syndicate: {
    id: 'syndicate',
    name: 'Blackglass Cartel',
    shortName: 'Cartel',
    color: '#f87171',   // red-400
    description:
      'Runs what the beacons do not reach. It buys anything, sells what others will not, and remembers every debt.',
    baseRep: -300,
    repMin: -1000,
    repMax: 1000,
    territoryBias: 0.58,   // outer fringe
    aggression: 3,
  },

  /**
   * Longroad Families — travellers who never settled.
   * No fixed territory; their roaming stations appear throughout the galaxy.
   * Neutral starting rep; quests and exploration raise standing.
   */
  covenant: {
    id: 'covenant',
    name: "Longroad Families",
    shortName: 'Longroad',
    color: '#a78bfa',   // violet-400
    description:
      'Their ancestors set out before the beacons and never stopped. They trade old charts, salvage and news.',
    baseRep: 0,
    repMin: -1000,
    repMax: 1000,
    territoryBias: 0.0,   // nomadic — appears everywhere
    aggression: 1,
  },
};

/** <summary>How two factions regard each other. It decides how tightly the borders between their regions are controlled.</summary> */
export type FactionRelation = 'friendly' | 'neutral' | 'rival';

/** <summary>How each pair of factions regards each other. The Authority's law and taxes put it at odds with both the Commission's guilds and the Cartel; the Longroad trades with everyone.</summary> */
export const FACTION_RELATIONS: Record<FactionId, Record<FactionId, FactionRelation>> = {
  concordat: { concordat: 'friendly', veldris: 'rival', syndicate: 'rival', covenant: 'friendly' },
  veldris: { concordat: 'rival', veldris: 'friendly', syndicate: 'neutral', covenant: 'friendly' },
  syndicate: { concordat: 'rival', veldris: 'neutral', syndicate: 'friendly', covenant: 'neutral' },
  covenant: { concordat: 'friendly', veldris: 'friendly', syndicate: 'neutral', covenant: 'friendly' },
};

/** Ordered list for iteration (UI, reports, etc.). */
export const FACTION_ORDER: FactionId[] = ['concordat', 'veldris', 'syndicate', 'covenant'];

/**
 * Human-readable region names used when assigning galaxy sectors to factions.
 * galaxy.gen.ts picks from these deterministically.
 */
export const REGION_NAMES: Record<FactionId, string[]> = {
  concordat: [
    'Lantern Reach', 'Solace Basin', 'Lamplit Core', 'Signal Basin',
    'High Mandate', 'Quiet Harbour', 'Long Meridian', 'Inner Prosperity',
  ],
  veldris: [
    'Veldris March', 'Commission Span', 'Forge Corridor', "Guild's Passage",
    'Smelter Row', 'Transit Belt', 'Ore Reaches', 'Refinery Expanse',
  ],
  syndicate: [
    'Blackglass Fringe', 'Shadow Shelf', 'Black Corridor', 'Cartel Deep',
    'Void Margin', 'Contraband Reach', 'Outlaw Expanse', 'Dark Perimeter',
  ],
  covenant: [
    "Wanderer's Run", 'Nomad Circuit', 'Open Drift', 'Ancient Passage',
    'Pilgrim Way', 'Roaming Expanse', 'Chart Void', 'Drifter Corridor',
  ],
};

/** <summary>Names for regions no faction holds.</summary> */
export const UNCLAIMED_REGION_NAMES: string[] = [
  'Hollow Reach', 'Ashen Drift', 'Farfall Expanse', 'Stillwater Deep',
  'Ember Wastes', 'Pale Verge', 'Silent Tract', 'Cinder Marches',
];

/** Null/unclaimed system region name when no faction controls a sector. */
export const NULL_REGION_NAME = 'Unclaimed Space';
