import type { WingType } from '@/types/game.types';

/** <summary>The main line of business a corporation picks when it is founded. It steers suggestions and makes some licences cheaper; it never locks anything.</summary> */
export type FocusId = 'mercenary' | 'explorer' | 'trader' | 'industrialist';

/** <summary>Where a new corporation's first fleet starts: at HQ, or in the low-security system nearest to it.</summary> */
export type FocusStartPlace = 'hq' | 'border';

/** <summary>What a corporation with a given focus is founded with.</summary> */
export interface FocusStart {
  /** <summary>Hulls in the first fleet, one entry per ship.</summary> */
  hulls: readonly string[];
  fleetName: string;
  wingName: string;
  wingType: WingType;
  credits: number;
  /** <summary>Goods waiting at HQ, keyed by resource id.</summary> */
  goods: Readonly<Record<string, number>>;
  place: FocusStartPlace;
  /** <summary>How many low-security systems around the border are already charted.</summary> */
  chartedLowsec: number;
}

/** <summary>One focus: its name, what it earns from and what it starts with.</summary> */
export interface FocusDefinition {
  id: FocusId;
  name: string;
  /** <summary>What a corporation with this focus earns from.</summary> */
  earnsFrom: string;
  /** <summary>What it spends its marks on to grow.</summary> */
  growsBy: string;
  /** <summary>The first thing Next moves asks for.</summary> */
  firstMove: string;
  start: FocusStart;
}

/** <summary>Every focus, keyed by id.</summary> */
export const FOCUS_DEFINITIONS: Readonly<Record<FocusId, FocusDefinition>> = {
  mercenary: {
    id: 'mercenary',
    name: 'Mercenary',
    earnsFrom: 'Bounties and combat loot',
    growsBy: 'More and bigger warships',
    firstMove: 'Patrol a pirate system',
    start: {
      hulls: ['frigate', 'frigate'],
      fleetName: 'First Patrol',
      wingName: 'Combat Wing',
      wingType: 'combat',
      credits: 10_000,
      goods: {},
      place: 'border',
      chartedLowsec: 25,
    },
  },
  explorer: {
    id: 'explorer',
    name: 'Explorer',
    earnsFrom: 'Research cores and hidden ore pockets',
    growsBy: 'More survey ships, rarer sites',
    firstMove: 'Scan your home system',
    start: {
      hulls: ['frigate'],
      fleetName: 'First Survey',
      wingName: 'Survey Wing',
      wingType: 'recon',
      credits: 40_000,
      goods: {},
      place: 'hq',
      chartedLowsec: 0,
    },
  },
  trader: {
    id: 'trader',
    name: 'Trader',
    earnsFrom: 'Price gaps between systems',
    growsBy: 'More Haulers, routes and posts',
    firstMove: 'Start a trade route',
    start: {
      hulls: ['hauler'],
      fleetName: 'First Freight',
      wingName: 'Freight Wing',
      wingType: 'mining',
      credits: 32_000,
      goods: {},
      place: 'hq',
      chartedLowsec: 0,
    },
  },
  industrialist: {
    id: 'industrialist',
    name: 'Industrialist',
    earnsFrom: 'Ore, minerals and built goods',
    growsBy: 'Haulers, cheaper inputs, better blueprints',
    firstMove: 'Refine Ferrock into minerals',
    start: {
      hulls: ['mining-frigate'],
      fleetName: 'Mining Wing Alpha',
      wingName: 'Starter Mining Wing',
      wingType: 'mining',
      credits: 40_000,
      goods: { ferrock: 2_000 },
      place: 'hq',
      chartedLowsec: 0,
    },
  },
};

/** <summary>Every focus in the order it is shown.</summary> */
export const FOCUS_IDS: readonly FocusId[] = ['mercenary', 'explorer', 'trader', 'industrialist'];

/** <summary>Every focus a corporation follows, the main one first.</summary> */
export function corpFocuses(corp: { focus?: FocusId; moreFocuses?: readonly FocusId[] }): FocusId[] {
  return corp.focus ? [corp.focus, ...(corp.moreFocuses ?? [])] : [];
}
