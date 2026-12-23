import type { AnomalyType, GameState } from '@/types/game.types';
import { hasStep, isQuiet } from '@/game/paths/charter.rules';
import { chartFate, chartIsFull, keptSignals } from '@/game/paths/charts';
import { regionMap, systemOf } from '@/game/paths/places';
import { hasSkillsTaken, treeValue } from '@/game/tree/effects';
import type { TreeKey } from '@/game/tree/keys';
import { rngFor } from '@/game/utils/prng';
import type { SystemSecurity } from '@/types/galaxy.types';

/** <summary>How a system's signals are rolled: how often, how many more than usual, and which kinds.</summary> */
export interface SignalRules {
  /** <summary>Hours between fresh signals.</summary> */
  hours: number;
  /** <summary>Signals on top of the usual number. A part of one is the chance of one more.</summary> */
  extra: number;
  /** <summary>What the chance of a wormhole is multiplied by.</summary> */
  wormholes: number;
  /** <summary>False when guarded sites do not appear.</summary> */
  guarded: boolean;
  /** <summary>What the strength and loot of Dark space guardians are multiplied by.</summary> */
  guardScale: number;
  /** <summary>The week whose hidden site is in this system, or null.</summary> */
  darkWeek: number | null;
  /** <summary>What the chance of each kind of signal is multiplied by; 1 when missing.</summary> */
  odds?: Partial<Record<AnomalyType, number>>;
  /** <summary>How likely a wormhole is in Dim space, against an archive; none when missing.</summary> */
  lowWormholes?: number;
  /** <summary>What the time a new wormhole stays open is multiplied by.</summary> */
  wormholeLife?: number;
  /** <summary>What the ships a new wormhole lets through are multiplied by.</summary> */
  wormholeMass?: number;
}

/** <summary>How signals are rolled where no charter or kept chart changes them.</summary> */
export const PLAIN_SIGNALS: SignalRules = { hours: 6, extra: 0, wormholes: 1, guarded: true, guardScale: 1, darkWeek: null };

const WEEK_MS = 7 * 24 * 3_600_000;

/** <summary>The week a moment falls in, for laws that work by the week.</summary> */
export function weekOf(nowMs: number): number {
  return Math.floor(nowMs / WEEK_MS);
}

/** <summary>The system that hides a region's Dark sky site in a week. It is never shown to the player.</summary> */
export function darkSkySystem(seed: number, regionIndex: number, week: number): string | null {
  const systems = regionMap(seed).get(regionIndex);
  return systems ? systems[Math.floor(rngFor(seed, `dark-${regionIndex}-${week}`)() * systems.length)].id : null;
}

const SIGNALS_BY_SECURITY: Readonly<Record<SystemSecurity, TreeKey>> = { highsec: 'signalsHigh', lowsec: 'signalsLow', nullsec: 'signalsNull' };
const ODDS_KEYS: ReadonlyArray<readonly [AnomalyType, TreeKey]> = [['ore-pocket', 'turnOre'], ['data-site', 'turnData'], ['relic-site', 'turnRelic'], ['combat-site', 'turnCombat'], ['wormhole', 'turnWormhole']];

function skillRules(state: GameState, security: SystemSecurity): Partial<SignalRules> {
  return {
    odds: Object.fromEntries(ODDS_KEYS.map(([type, key]) => [type, 1 + treeValue(state, key)])),
    lowWormholes: treeValue(state, 'doorsLow'),
    wormholeLife: 1 + treeValue(state, 'doorLife'),
    wormholeMass: 1 + treeValue(state, 'doorMass'),
    extra: treeValue(state, 'signals') + treeValue(state, SIGNALS_BY_SECURITY[security]),
  };
}

/** <summary>True when a skill about charted space counts in a system: its whole constellation is charted.</summary> */
export function isKnownSpace(state: GameState, systemId: string): boolean {
  if (treeValue(state, 'known') === 0) return false;
  const system = systemOf(state.galaxy.seed, systemId);
  return !!system && chartIsFull(state, system);
}

/** <summary>What a skill about charted space multiplies the scan speed in a system by.</summary> */
export function knownScanRate(state: GameState, systemId: string): number {
  return isKnownSpace(state, systemId) ? 1 + treeValue(state, 'known') : 1;
}

/** <summary>How a system's signals are rolled now.</summary> */
export function signalRules(state: GameState, systemId: string): SignalRules {
  const skilled = hasSkillsTaken(state);
  if (!skilled && !state.paths?.charters?.length && !state.paths?.charts) return PLAIN_SIGNALS;
  const system = systemOf(state.galaxy.seed, systemId);
  if (!system) return PLAIN_SIGNALS;
  const week = weekOf(state.lastUpdatedAt);
  const dark = hasStep(state, system, 'survey', 5) && state.paths?.darkFound?.[system.regionIndex] !== week && darkSkySystem(state.galaxy.seed, system.regionIndex, week) === systemId;
  const skills = skilled ? skillRules(state, system.security) : {};
  return {
    ...skills,
    hours: hasStep(state, system, 'survey', 1) ? 4 : PLAIN_SIGNALS.hours,
    extra: (chartFate(state, system) === 'kept' ? keptSignals(state) : 0) + (skills.extra ?? 0),
    wormholes: hasStep(state, system, 'survey', 4) ? 2 : 1,
    guarded: !isQuiet(state, system, 'guardians'),
    guardScale: system.security === 'nullsec' && hasStep(state, system, 'survey', 3) ? 500 / 240 : 1,
    darkWeek: dark ? week : null,
  };
}
