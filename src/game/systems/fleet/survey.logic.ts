import type { GameState, PlayerFleet, SurveyReport } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { systemById } from '@/game/galaxy/jumpGraph';
import { nextSurveyStop } from '@/game/systems/fleet/roaming.logic';
import { signalCycle, systemWorkedOut } from '@/game/systems/fleet/sites.logic';
import { getOperationalFleetShipIds } from '@/game/systems/fleet/wings.logic';
import { signalRules } from '@/game/paths/signal.rules';

/** <summary>The most scan reports kept.</summary> */
export const SURVEY_REPORTS_MAX = 20;

/** <summary>True for a fleet that is scanning the system it is in now.</summary> */
export function isScanningHere(fleet: PlayerFleet): boolean {
  return fleet.isScanning && !fleet.fleetOrder && !fleet.combatOrder && getOperationalFleetShipIds(fleet).length > 0;
}

function reportOf(state: GameState, systems: StarSystem[], fleet: PlayerFleet, since: number, nowMs: number): SurveyReport {
  const systemId = fleet.currentSystemId;
  const worked = (state.systems.fleet.discoveries ?? []).filter(entry => entry.fleetId === fleet.id && entry.systemId === systemId && entry.timestamp > since);
  const loot: Record<string, number> = {};
  for (const entry of worked) for (const [id, amount] of Object.entries(entry.loot ?? {})) loot[id] = (loot[id] ?? 0) + amount;
  return {
    id: `survey-${fleet.id}-${systemId}-${nowMs}`,
    timestamp: nowMs,
    fleetId: fleet.id,
    fleetName: fleet.name,
    systemId,
    systemName: systemById(systems, systemId)?.name ?? systemId,
    worked: worked.map(entry => entry.anomalyType).reverse(),
    left: (state.galaxy.anomalies?.[systemId] ?? []).filter(anomaly => anomaly.revealed && !anomaly.depleted).map(anomaly => anomaly.type),
    signals: (state.galaxy.anomalies?.[systemId] ?? []).length,
    loot,
    credits: worked.reduce((sum, entry) => sum + (entry.credits ?? 0), 0),
    nextSystemId: nextSurveyStop(state, systems, fleet, nowMs),
  };
}

/**
 * <summary>Writes one report for each scanning fleet whose system has just been scanned out, whether or not it held anything. Runs once per tick, after sites are worked.</summary>
 * <param name="state">The game state.</param>
 * <param name="systems">Every system in the galaxy.</param>
 * <param name="previousMs">The game time before this tick.</param>
 * <param name="nowMs">The game time of this tick.</param>
 */
export function tickSurveyReports(state: GameState, systems: StarSystem[], previousMs: number, nowMs: number): GameState {
  const reports: SurveyReport[] = [];
  const changed: Record<string, PlayerFleet> = {};
  for (const fleet of Object.values(state.systems.fleet.fleets)) {
    if (!isScanningHere(fleet)) continue;
    const systemId = fleet.currentSystemId;
    const visit = fleet.surveyVisit?.systemId === systemId ? fleet.surveyVisit : { systemId, since: previousMs };
    const cycle = signalCycle(nowMs, signalRules(state, systemId).hours);
    if (visit.reported !== cycle && systemWorkedOut(state, fleet, nowMs)) {
      reports.push(reportOf(state, systems, fleet, visit.since, nowMs));
      changed[fleet.id] = { ...fleet, surveyVisit: { systemId, since: nowMs, reported: cycle } };
    } else if (visit !== fleet.surveyVisit) {
      changed[fleet.id] = { ...fleet, surveyVisit: visit };
    }
  }
  if (Object.keys(changed).length === 0) return state;
  const { fleet } = state.systems;
  return {
    ...state,
    systems: {
      ...state.systems,
      fleet: {
        ...fleet,
        fleets: { ...fleet.fleets, ...changed },
        ...(reports.length > 0 ? { surveyReports: [...reports, ...(fleet.surveyReports ?? [])].slice(0, SURVEY_REPORTS_MAX) } : {}),
      },
    },
  };
}
