import { useMemo } from 'react';
import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { npcLaneLinesAt } from '@/game/selectors/convoys';
import { selectFleetSummaries, type FleetSummary } from '@/game/selectors/fleets';
import { ANOMALY_LABEL, beltDeposits, systemStructures, visibleAnomalies } from '@/game/selectors/system';
import { fleetLegAt, laneTraders, neighbourToward, systemNeighbours, type FleetLeg } from '@/game/selectors/systemLanes';
import { isScanningHere } from '@/game/systems/fleet/survey.logic';
import { formatPercent, type ArtRef } from '@/ui/primitives';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { systemIndexFromId } from '@/ui/inspector/inspectorData';
import { OPERATION_COLOR } from '@/ui/scene/galaxy/operationsView';
import { anomalyPoint, buildSystemChart, fleetPoint, oreColor, placeGates, selectionKey, type SystemSelection } from '@/ui/scene/system/chartModel';
import type { BeltLook, ChartMarker } from '@/ui/scene/system/chartPaint';

/** <summary>One row of the list beside the chart.</summary> */
export interface ChartRow {
  key: string;
  selection: SystemSelection;
  name: string;
  note: string;
  color: string;
  /** <summary>The picture of the station, ship or ore, or null for a row without one.</summary> */
  art: ArtRef | null;
}

const FULL_HOLD = 0.9;
const STRUCTURE_LIFT = 20;

const FLEET_COLOR: Record<FleetSummary['state'], string> = {
  mining: OPERATION_COLOR.mining,
  exploring: OPERATION_COLOR.mining,
  hauling: OPERATION_COLOR.trade,
  transit: OPERATION_COLOR.trade,
  combat: OPERATION_COLOR.combat,
  idle: '#cbd5e1',
};

function markerArt(marker: ChartMarker): ArtRef | null {
  if (marker.glyph === 'station' || marker.glyph === 'outpost') return { place: 'station' };
  if (marker.glyph === 'fleet') return marker.hull ? { hull: marker.hull } : null;
  return { place: 'explore' };
}

/** <summary>Everything the System view shows of one system: its chart, the markers on it, the lanes around it and the list beside it.</summary> */
export function useSystemChart(state: GameState, system: StarSystem, now: number) {
  const { galaxy } = state;
  const chart = useMemo(() => buildSystemChart(system), [system]);

  const fleets = useMemo(() => {
    const legs = new Map<string, FleetLeg>();
    for (const fleet of Object.values(state.systems.fleet.fleets)) {
      const leg = fleetLegAt(fleet, system.id, now);
      if (leg) legs.set(fleet.id, leg);
    }
    const summaries = selectFleetSummaries(state).filter(fleet => fleet.systemId === system.id || legs.has(fleet.id));
    return { summaries, legs };
  }, [state, system.id, now]);

  const inUse = [...new Set([...fleets.legs.values()].map(leg => leg.neighbourId))].sort().join('|');
  const neighbours = useMemo(
    () => systemNeighbours({ seed: galaxy.seed, visitedSystems: galaxy.visitedSystems, currentSystemId: galaxy.currentSystemId }, system, inUse ? inUse.split('|') : []),
    [galaxy.seed, galaxy.visitedSystems, galaxy.currentSystemId, system, inUse],
  );
  const gates = useMemo(() => placeGates(neighbours), [neighbours]);

  const tradersAt = useMemo(() => {
    const systems = generateGalaxy(galaxy.seed);
    const byId = new Map(systems.map(entry => [entry.id, entry]));
    const lines = npcLaneLinesAt(state, systems, system.id);
    const laneOf = new Map(lines.flatMap(line => {
      const other = byId.get(line.fromId === system.id ? line.toId : line.fromId);
      const lane = other && neighbourToward(neighbours, system, other);
      return lane ? [[line.id, lane.id] as const] : [];
    }));
    return (nowMs: number) => laneTraders(system, lines, laneOf, nowMs);
  }, [state, galaxy.seed, system, neighbours]);

  const structures = systemStructures(state, system, systemIndexFromId(system.id));
  const anomalies = visibleAnomalies(state, system.id);

  const belts = useMemo(() => {
    const looks: Record<string, BeltLook> = {};
    for (const { body } of chart.belts) {
      const deposits = beltDeposits(state, system.id, body);
      const open = deposits.filter(deposit => deposit.status !== 'locked');
      const full = open.reduce((sum, deposit) => sum + deposit.unitsFull, 0);
      const left = full > 0 ? open.reduce((sum, deposit) => sum + deposit.unitsLeft, 0) / full : 1;
      const amount = left < 1 ? `${formatPercent(left)} left` : deposits.flatMap(deposit => deposit.oreNames).join(', ');
      const mining = deposits.some(deposit => deposit.status === 'mining');
      looks[body.id] = {
        name: body.name.startsWith(`${system.name} `) ? body.name.slice(system.name.length + 1) : body.name,
        left: Object.fromEntries(deposits.map(deposit => [deposit.beltId, deposit.unitsLeft / Math.max(1, deposit.unitsFull)])),
        locked: Object.fromEntries(deposits.map(deposit => [deposit.beltId, deposit.status === 'locked'])),
        detail: open.length === 0 ? 'locked' : left <= 0 ? 'mined out' : mining ? `mining, ${amount}` : amount,
        tone: open.length === 0 || left <= 0 ? '#94a3b8' : '#e2e8f0',
      };
    }
    return looks;
  }, [state, system.id, system.name, chart]);

  const markers: ChartMarker[] = [];
  if (structures.station) {
    markers.push({
      selection: { kind: 'station' }, glyph: 'station', at: chart.station, lift: STRUCTURE_LIFT, scan: null, leg: null,
      color: structures.isHq ? OPERATION_COLOR.hq : '#cbd5e1',
      label: structures.station.name,
      detail: structures.isHq ? 'HQ' : structures.isDocked ? 'docked' : structures.isRegistered ? 'registered' : 'station',
    });
  }
  if (structures.outpost) {
    markers.push({
      selection: { kind: 'outpost' }, glyph: 'outpost', at: chart.outpost, lift: STRUCTURE_LIFT, scan: null, leg: null,
      color: OPERATION_COLOR.outpost, label: structures.outpost.name, detail: structures.isOutpostHq ? 'HQ' : 'outpost',
    });
  }
  const hidden = anomalies.filter(anomaly => !anomaly.revealed);
  const scanned = Object.values(state.systems.fleet.fleets).some(fleet => fleet.currentSystemId === system.id && isScanningHere(fleet));
  for (const anomaly of anomalies) {
    const percent = Math.floor(anomaly.scanProgress);
    markers.push({
      selection: { kind: 'anomaly', id: anomaly.id }, glyph: anomaly.revealed ? 'site' : 'signal', at: anomalyPoint(anomaly.id), lift: 34, leg: null,
      scan: !anomaly.revealed && (scanned || anomaly.scanProgress > 0) ? anomaly.scanProgress / 100 : null,
      color: OPERATION_COLOR.outpost,
      label: anomaly.revealed ? ANOMALY_LABEL[anomaly.type] : 'Unknown signal',
      detail: anomaly.revealed ? 'ready' : `scan ${percent}%`,
    });
  }
  const slots = new Map<string, number>();
  for (const fleet of fleets.summaries) {
    const source = state.systems.fleet.fleets[fleet.id];
    const beltId = source?.shipIds.map(id => state.systems.fleet.ships[id]).find(ship => ship?.activity === 'mining' && ship.assignedBeltId)?.assignedBeltId ?? null;
    const belt = beltId ? chart.belts.find(entry => entry.body.beltIds.includes(beltId))?.body.id ?? null : null;
    const signal = !belt && source && isScanningHere(source) ? hidden[0]?.id ?? null : null;
    const slotKey = belt ?? signal ?? 'parked';
    const slot = slots.get(slotKey) ?? 0;
    slots.set(slotKey, slot + 1);
    const leg = fleets.legs.get(fleet.id) ?? null;
    const other = leg ? neighbours.find(entry => entry.id === leg.neighbourId) : null;
    const doing = leg ? (leg.outbound ? `to ${other?.name ?? 'the next system'}` : 'arriving') : fleet.state === 'exploring' && signal ? 'scanning' : fleet.state === 'transit' ? 'leaving' : fleet.state;
    const fullHold = fleet.holdFraction !== null && fleet.holdFraction >= FULL_HOLD;
    markers.push({
      selection: { kind: 'fleet', id: fleet.id }, glyph: 'fleet', hull: fleet.hulls[0]?.shipClass, at: fleetPoint(chart, belt, signal, slot), lift: leg ? 24 : 30 + slot * 12, scan: null, leg,
      color: fullHold ? '#fbbf24' : FLEET_COLOR[fleet.state],
      label: fleet.name,
      detail: fullHold ? `${doing}, hold ${formatPercent(fleet.holdFraction ?? 0)}` : doing,
    });
  }

  const rowOrder: Array<ChartMarker['glyph']> = ['station', 'outpost', 'fleet', 'site', 'signal'];
  const rows: ChartRow[] = [
    ...[...markers].sort((a, b) => rowOrder.indexOf(a.glyph) - rowOrder.indexOf(b.glyph)).map(marker => ({
      key: selectionKey(marker.selection), selection: marker.selection, name: marker.label, note: marker.detail, color: marker.color, art: markerArt(marker),
    })),
    ...chart.belts.map(({ body }) => ({
      key: `body:${body.id}`, selection: { kind: 'body', id: body.id } as const, name: belts[body.id]?.name ?? body.name, note: belts[body.id]?.detail ?? '', color: oreColor(body.beltIds[0]), art: { good: ORE_BELTS[body.beltIds[0]]?.outputs[0]?.resourceId ?? '' },
    })),
  ];
  const quietRows: ChartRow[] = [
    ...chart.planets.map(({ body }) => ({ key: `body:${body.id}`, selection: { kind: 'body', id: body.id } as const, name: body.name, note: '', color: body.color, art: null })),
    ...neighbours.map(entry => ({ key: `gate:${entry.id}`, selection: { kind: 'gate', id: entry.id } as const, name: entry.name, note: `${entry.distanceLy.toFixed(1)} ly`, color: entry.starColor, art: null })),
  ];

  return { chart, systems: generateGalaxy(galaxy.seed), gates, belts, markers, rows, quietRows, tradersAt, neighbours, structures, fleets: fleets.summaries };
}
