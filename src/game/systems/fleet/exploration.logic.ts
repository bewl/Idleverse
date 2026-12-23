/**
 * Exploration tick — Phase 4.
 *
 * Each tick, every fleet with isScanning = true advances scan progress on all
 * unrevealed anomalies in its current system.  On revelation, a DiscoveryEntry
 * is added to the fleet discoveries log.
 *
 * Scan formula:
 *   progressPerSecond = fleetScanStrength × anomaly.signatureRadius / SCAN_DIFFICULTY
 *   fleetScanStrength = Σ ships × hull.baseSensorStrength × (1 + scanStrengthModules)
 *                       × (1 + the corporation's, the pilot's and the commander's scan bonuses)
 */

import { getPilotScanBonus } from './pilot.logic';
import type { GameState, Anomaly, DiscoveryEntry, PlayerFleet } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { refreshSignals } from './sites.logic';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getCombinedCommanderBonus } from './commander.logic';
import { getOperationalFleetShipIds, getWingByShipId } from './wings.logic';
import { systemById } from '@/game/galaxy/jumpGraph';
import { moduleEffectScale } from './shipSkills';
import { knownScanRate, signalRules } from '@/game/paths/signal.rules';
import { crewScanRate, signalScanRate } from '@/game/tree/siteRules';

// ─── Result type ─────────────────────────────────────────────────────────

export interface ExplorationTickResult {
  /** Updated anomaly map (only systems that changed). */
  updatedAnomalies: Record<string, Anomaly[]>;
  /** New discovery log entries (newly revealed anomalies). */
  newDiscoveries: DiscoveryEntry[];
  /** <summary>Systems whose signals were rolled afresh this tick, with the cycle they now belong to.</summary> */
  signalCycles?: Record<string, number>;
}

// ─── Sensor strength helpers ─────────────────────────────────────────────

/** <summary>How hard signals are to scan. A signal takes this much, divided by its signature radius and the scan strength on it, for each percent.</summary> */
export const SCAN_DIFFICULTY = 1000;

/**
 * <summary>How many percent of a signal are scanned each second. The smaller its signature, the slower.</summary>
 * <param name="strength">The scan strength of the fleets on it.</param>
 * <param name="signatureRadius">The signal's signature radius.</param>
 */
export function scanPercentPerSecond(strength: number, signatureRadius: number): number {
  return (strength * signatureRadius) / SCAN_DIFFICULTY;
}

function getModuleScanBonus(ship: import('@/types/game.types').ShipInstance): number {
  let total = 0;
  for (const slotType of ['high', 'mid', 'low'] as const) {
    for (const moduleId of ship.fittedModules[slotType]) {
      const mod = MODULE_DEFINITIONS[moduleId];
      if (mod?.effects['scan-strength']) total += mod.effects['scan-strength'];
    }
  }
  return total;
}

export function getFleetScanStrength(state: GameState, fleet: PlayerFleet): number {
  const baseSpeedBonus = (state.modifiers['scan-speed'] ?? 0) + (state.modifiers['sensor-strength'] ?? 0) + (state.modifiers['scan-strength'] ?? 0);
  const operationalShipIds = new Set(getOperationalFleetShipIds(fleet));
  let total = 0;
  for (const shipId of fleet.shipIds) {
    if (!operationalShipIds.has(shipId)) continue;
    const ship = state.systems.fleet.ships[shipId];
    if (!ship) continue;
    const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
    if (!hull) continue;
    const base   = hull.baseSensorStrength;
    const pilot = ship.assignedPilotId ? state.systems.fleet.pilots[ship.assignedPilotId] : undefined;
    const module = getModuleScanBonus(ship) * moduleEffectScale(state.modifiers, pilot);
    const wing = getWingByShipId(fleet, ship.id);
    const commanderBonus = getCombinedCommanderBonus(state.systems.fleet.pilots, fleet, wing, 'scan-speed');
    total += base * (1 + module) * (1 + baseSpeedBonus + getPilotScanBonus(pilot) + commanderBonus);
  }
  return total * crewScanRate(state, operationalShipIds.size);
}

const idLists = new WeakMap<readonly StarSystem[], string[]>();

function systemIds(systems: readonly StarSystem[]): string[] {
  let ids = idLists.get(systems);
  if (!ids) idLists.set(systems, ids = systems.map(system => system.id));
  return ids;
}

// ─── Main exploration tick ────────────────────────────────────────────────

export function tickExploration(
  state: GameState,
  deltaSeconds: number,
): ExplorationTickResult {
  const result: ExplorationTickResult = {
    updatedAnomalies: {},
    newDiscoveries: [],
  };

  // Find all scanning fleets
  const scanningFleets = Object.values(state.systems.fleet.fleets).filter(
    f => f.isScanning && !f.fleetOrder && getOperationalFleetShipIds(f).length > 0,
  );
  if (scanningFleets.length === 0) return result;

  const galaxy       = generateGalaxy(state.galaxy.seed);
  const allSystemIds = systemIds(galaxy);
  const nowMs        = state.lastUpdatedAt + Math.round(deltaSeconds * 1000);

  const anomaliesAt = (id: string): Anomaly[] | undefined => result.updatedAnomalies[id] ?? state.galaxy.anomalies?.[id];

  for (const fleet of scanningFleets) {
    const systemId = fleet.currentSystemId;
    const system   = systemById(galaxy, systemId);
    if (!system) continue;

    const refreshed = refreshSignals(anomaliesAt(systemId), state.galaxy.signalCycles?.[systemId], systemId, system.security, allSystemIds, nowMs, signalRules(state, systemId));
    if (refreshed.changed) {
      result.updatedAnomalies[systemId] = refreshed.anomalies;
      result.signalCycles = { ...(result.signalCycles ?? {}), [systemId]: refreshed.cycle };
    }

    const fleetStrength = getFleetScanStrength(state, fleet);
    if (fleetStrength <= 0) continue;

    const currentAnomalies = refreshed.anomalies;
    const knownRate = knownScanRate(state, systemId);
    let changed = false;
    const updatedList = currentAnomalies.map(anomaly => {
      // Skip already revealed, depleted, or expired
      if (anomaly.revealed || anomaly.depleted) return anomaly;
      if (anomaly.expiresAt !== null && nowMs > anomaly.expiresAt) {
        changed = true;
        return { ...anomaly, depleted: true };
      }

      const progressPerSecond = scanPercentPerSecond(fleetStrength, anomaly.signatureRadius) * signalScanRate(state, anomaly.type) * knownRate;
      const newProgress = Math.min(100, anomaly.scanProgress + progressPerSecond * deltaSeconds);
      const justRevealed = !anomaly.revealed && newProgress >= 100;

      if (justRevealed) {
        changed = true;
        result.newDiscoveries.push({
          id:          `disc-${anomaly.id}`,
          timestamp:   nowMs,
          anomalyType: anomaly.type,
          anomalyName: anomaly.name,
          systemId,
          systemName:  system.name,
        });
        return { ...anomaly, scanProgress: 100, revealed: true };
      }

      if (newProgress !== anomaly.scanProgress) {
        changed = true;
        return { ...anomaly, scanProgress: newProgress };
      }

      return anomaly;
    });

    if (changed) {
      result.updatedAnomalies[systemId] = updatedList;
    }
  }

  return result;
}
