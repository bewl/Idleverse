import type { AnomalyType, GameState, PlayerFleet } from '@/types/game.types';
import type { StarSystem, SystemSecurity } from '@/types/galaxy.types';
import { COUNT_RANGES, SIGNATURE_RADIUS, signalPool } from '@/game/galaxy/anomaly.gen';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { knownScanRate, signalRules, type SignalRules } from '@/game/paths/signal.rules';
import { hqPricer } from '@/game/selectors/hq';
import { getFleetScanStrength, scanPercentPerSecond } from '@/game/systems/fleet/exploration.logic';
import { beatsTypicalGuardians, forecastSites, rolledThisCycle, signalCycle, siteGuardian, siteLoot } from '@/game/systems/fleet/sites.logic';
import { isScanningHere } from '@/game/systems/fleet/survey.logic';
import { isGuarded, signalScanRate } from '@/game/tree/siteRules';

/** <summary>What a scan of one system comes to now.</summary> */
export interface ScanStatus {
  systemId: string;
  systemName: string;
  /** <summary>The fleets scanning there.</summary> */
  fleets: Array<{ id: string; name: string }>;
  /** <summary>Signals not scanned yet; null in the moment before the scan starts.</summary> */
  signals: number | null;
  /** <summary>Seconds until the last signal is scanned.</summary> */
  remainingSeconds: number;
  /** <summary>Seconds that signal takes from nothing at the present strength.</summary> */
  totalSeconds: number;
  /** <summary>How much of the scan is done, 0 to 1.</summary> */
  progress: number;
  /** <summary>Seconds until the system has fresh signals.</summary> */
  freshInSeconds: number;
  /** <summary>Hours between fresh signals there.</summary> */
  cycleHours: number;
}

/**
 * <summary>Every system the player's fleets are scanning, with how far along each scan is.</summary>
 * <param name="state">The game state.</param>
 * <param name="now">The time now, in ms.</param>
 */
export function selectScans(state: GameState, now: number): ScanStatus[] {
  if (!state.unlocks['system-exploration']) return [];
  const bySystem = new Map<string, PlayerFleet[]>();
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (!isScanningHere(fleet)) continue;
    const here = bySystem.get(fleet.currentSystemId);
    if (here) here.push(fleet);
    else bySystem.set(fleet.currentSystemId, [fleet]);
  }
  return [...bySystem].map(([systemId, fleets]) => {
    const strength = fleets.reduce((sum, fleet) => sum + getFleetScanStrength(state, fleet), 0);
    const { hours } = signalRules(state, systemId);
    const started = rolledThisCycle(state, systemId, now);
    const hidden = started ? (state.galaxy.anomalies?.[systemId] ?? []).filter(anomaly => !anomaly.revealed && !anomaly.depleted) : [];
    let remainingSeconds = 0;
    let totalSeconds = 0;
    let progress = started ? 1 : 0;
    for (const signal of hidden) {
      const perSecond = Math.max(1e-6, scanPercentPerSecond(strength, signal.signatureRadius) * signalScanRate(state, signal.type));
      const left = (100 - signal.scanProgress) / perSecond;
      if (left <= remainingSeconds) continue;
      remainingSeconds = left;
      totalSeconds = 100 / perSecond;
      progress = signal.scanProgress / 100;
    }
    return {
      systemId,
      systemName: getSystemById(state.galaxy.seed, systemId)?.name ?? systemId,
      fleets: fleets.map(fleet => ({ id: fleet.id, name: fleet.name })),
      signals: started ? hidden.length : null,
      remainingSeconds,
      totalSeconds,
      progress,
      freshInSeconds: Math.max(0, ((signalCycle(now, hours) + 1) * hours * 3_600_000 - now) / 1000),
      cycleHours: hours,
    };
  });
}

/** <summary>What a fleet can expect from scanning a system once.</summary> */
export interface ScanOdds {
  /** <summary>The chance of at least one site the fleet can work, 0 to 1.</summary> */
  chance: number;
  /** <summary>The average research cores, counting scans that find none.</summary> */
  datacores: number;
  /** <summary>The average worth of everything found at HQ prices, counting scans that find nothing.</summary> */
  worth: number;
  /** <summary>Seconds an average signal there takes the fleet to scan.</summary> */
  seconds: number;
}

const SAMPLES = 24;

function averageWorth(state: GameState, fleet: PlayerFleet, systemId: string, security: SystemSecurity, type: AnomalyType, rules: SignalRules, price: (id: string) => number): number {
  let total = 0;
  for (let sample = 0; sample < SAMPLES; sample++) {
    const site = {
      id: `sample-${sample}`, systemId, type, name: '', signatureRadius: 1, scanProgress: 100, revealed: true, depleted: false,
      bonusExpiresAt: null, linkedSystemId: null, massRemaining: null, expiresAt: null, ...(type === 'combat-site' ? { guardScale: rules.guardScale } : {}),
    };
    if (isGuarded(state, type)) {
      const guardian = siteGuardian(site, security, state);
      total += guardian.bounty + guardian.lootTable.reduce((sum, entry) => sum + entry.chance * ((entry.minQty + entry.maxQty) / 2) * price(entry.resourceId), 0);
    }
    if (type !== 'combat-site') {
      const loot = siteLoot(state, fleet, site, security);
      total += loot.credits + Object.entries(loot.goods).reduce((sum, [id, units]) => sum + units * price(id), 0);
    }
  }
  return total / SAMPLES;
}

/**
 * <summary>The odds, average haul and time of one scan, for the fleet's present skills and strength.</summary>
 * <param name="state">The game state.</param>
 * <param name="fleet">The fleet that would scan.</param>
 * <param name="system">The system.</param>
 */
export function scanOdds(state: GameState, fleet: PlayerFleet, system: StarSystem): ScanOdds {
  const { security } = system;
  const rules = signalRules(state, system.id);
  const pool = signalPool(security, rules);
  const forecast = forecastSites(state, fleet, security, system.id);
  const share = forecast.sites > 0 ? forecast.workable / forecast.sites : 0;
  const [least, most] = COUNT_RANGES[security].map(count => count + rules.extra);
  let missed = 0;
  for (let count = least; count <= most; count++) missed += Math.pow(1 - share, count) / (most - least + 1);
  const price = hqPricer(state);
  const beatsGuards = beatsTypicalGuardians(state, fleet, security, rules.guardScale);
  const canWork: Record<AnomalyType, boolean> = {
    'ore-pocket': true,
    'data-site': !!state.unlocks['loot-data-sites'],
    'relic-site': !!state.unlocks['loot-relic-sites'] && (!isGuarded(state, 'relic-site') || beatsGuards),
    'combat-site': beatsGuards,
    wormhole: false,
  };
  const worthOf = new Map(pool.map(({ type }) => [type, canWork[type] ? averageWorth(state, fleet, system.id, security, type, rules, price) : 0]));
  const strength = Math.max(1e-6, getFleetScanStrength(state, fleet));
  return {
    chance: 1 - missed,
    datacores: forecast.datacores,
    worth: forecast.sites * pool.reduce((sum, { type, odds }) => sum + odds * (worthOf.get(type) ?? 0), 0),
    seconds: pool.reduce((sum, { type, odds }) => sum + odds * 100 / (scanPercentPerSecond(strength, (SIGNATURE_RADIUS[type][0] + SIGNATURE_RADIUS[type][1]) / 2) * signalScanRate(state, type)), 0) / knownScanRate(state, system.id),
  };
}
