import { useEffect, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { FleetWing, GameState, PlayerFleet, ShipInstance, WingType } from '@/types/game.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getCombinedCommanderBonus } from '@/game/systems/fleet/commander.logic';
import { getShipOrderEtaSeconds } from '@/game/systems/fleet/fleet.orders';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getEscortWing, getHaulingWingEffectiveSecurityFilter, getWingCargoCapacity, getWingCargoUsed, getWingCurrentSystemId, getWingDispatchShipIds, hasActiveEscortWing } from '@/game/systems/fleet/wings.logic';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { describeWingActivity } from '@/ui/utils/fleetActivity';
import { ACTIVITY_TONE_STATUS, useSystemName } from '@/ui/features/fleets/fleetsView';
import { DetailSection, QuietNote, RosterRow, RosterRowButton, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, HullGlyph, Meter, StatusDot, formatCountdown, hullLabel } from '@/ui/primitives';

const WING_TYPES: ReadonlyArray<{ value: WingType; label: string; purpose: string }> = [
  { value: 'mining', label: 'Mining', purpose: 'mines the belt the fleet is assigned to' },
  { value: 'hauling', label: 'Hauling', purpose: 'carries ore home so miners keep working' },
  { value: 'combat', label: 'Combat', purpose: 'fights hostiles and can escort haulers' },
  { value: 'recon', label: 'Recon', purpose: 'scans systems and finds sites' },
  { value: 'industrial', label: 'Industrial', purpose: 'refines and supports on site' },
];

const WING_LABEL: Record<WingType, string> = Object.fromEntries(WING_TYPES.map(type => [type.value, type.label])) as Record<WingType, string>;

const POLICY_LABEL: Record<string, string> = {
  shortest: 'shortest route',
  safest: 'safest route',
  'avoid-null': 'avoiding null-sec',
  'avoid-low': 'high-sec only',
};

function shipName(ship: ShipInstance): string {
  return ship.customName ?? HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? ship.id;
}

function WingName({ fleetId, wing }: { fleetId: string; wing: FleetWing }) {
  const renameWing = useGameStore(s => s.renameFleetWing);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(wing.name);
  useEffect(() => setDraft(wing.name), [wing.name]);
  const save = () => {
    const next = draft.trim();
    if (next && next !== wing.name) renameWing(fleetId, wing.id, next);
    else setDraft(wing.name);
    setEditing(false);
  };
  if (!editing) return <ActionButton size="sm" tone="ghost" onClick={() => setEditing(true)}>Rename</ActionButton>;
  return (
    <input
      autoFocus
      aria-label="Wing name"
      value={draft}
      maxLength={32}
      onChange={event => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={event => {
        if (event.key === 'Enter') save();
        if (event.key === 'Escape') { setDraft(wing.name); setEditing(false); }
      }}
      className="min-w-0 flex-1 rounded-md border border-surface-600 bg-surface-950 px-2 py-1 font-ui text-ui-sm text-ink-strong focus:border-cyan-400 focus:outline-none"
    />
  );
}

function HaulingDetails({ fleet, wing, state }: { fleet: PlayerFleet; wing: FleetWing; state: GameState }) {
  const setEscort = useGameStore(s => s.setWingEscort);
  const dispatch = useGameStore(s => s.dispatchHaulingWingToHQ);
  const ships = state.systems.fleet.ships;
  const bonus = getCombinedCommanderBonus(state.systems.fleet.pilots, fleet, wing, 'commander-cargo-capacity');
  const capacity = getWingCargoCapacity(wing, ships, bonus);
  const used = getWingCargoUsed(wing);
  const escort = getEscortWing(fleet, wing);
  const escortActive = hasActiveEscortWing(fleet, wing);
  const policy = getHaulingWingEffectiveSecurityFilter(fleet, wing, ships);
  const escortOptions = fleet.wings.filter(candidate => candidate.type === 'combat' && candidate.id !== wing.id);
  const homeId = state.systems.factions.homeStationSystemId;
  const canSend = used > 0 && !wing.isDispatched && homeId !== null && fleet.currentSystemId !== homeId;
  const eta = wing.isDispatched
    ? getWingDispatchShipIds(fleet, wing).reduce((longest, id) => {
      const ship = ships[id];
      if (!ship?.fleetOrder) return longest;
      return Math.max(longest, getShipOrderEtaSeconds(state, ship, ship.fleetOrder, generateGalaxy(state.galaxy.seed), Date.now()));
    }, 0)
    : 0;

  return (
    <DetailSection title="Hauling" trailing={wing.isDispatched && eta > 0 ? `back in ${formatCountdown(eta)}` : undefined}>
      {capacity > 0 && (
        <Meter value={capacity > 0 ? used / capacity : 0} label={`${wing.name} cargo`} status={used / capacity >= 0.9 ? 'pending' : 'active'} size="md" showValue valueText={`${formatResourceAmount(used, 0)} / ${formatResourceAmount(capacity, 0)} m³`} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-ui text-ui-xs text-ink-muted">Escort</span>
        <SelectField
          label={`${wing.name} escort`}
          value={wing.escortWingId ?? ''}
          emptyLabel={escortOptions.length > 0 ? 'Travel alone' : 'No combat wing to escort'}
          options={escortOptions.map(option => ({ value: option.id, label: `${option.name} (${option.shipIds.length} ships)` }))}
          onChange={value => setEscort(fleet.id, wing.id, value || null)}
          disabled={escortOptions.length === 0}
        />
      </div>
      <p className="font-ui text-ui-xs text-ink-muted">
        {escortActive
          ? `${escort?.name ?? 'The escort'} flies with each run, so convoys take the ${POLICY_LABEL.shortest}.`
          : wing.escortWingId
            ? 'The escort wing has no ships yet, so convoys fly alone for now.'
            : `Unescorted convoys fly the ${POLICY_LABEL[policy] ?? policy}.`}
      </p>
      {canSend && <ActionButton size="sm" tone="primary" className="self-start" onClick={() => dispatch(fleet.id, wing.id)}>Send to HQ now</ActionButton>}
    </DetailSection>
  );
}

function WingDetail({ fleet, wing, state, focused }: { fleet: PlayerFleet; wing: FleetWing; state: GameState; focused: boolean }) {
  const designate = useGameStore(s => s.designateWingCommander);
  const assignShip = useGameStore(s => s.assignShipToWing);
  const deleteWing = useGameStore(s => s.deleteFleetWing);
  const ships = state.systems.fleet.ships;
  const pilots = state.systems.fleet.pilots;
  const wingShips = wing.shipIds.map(id => ships[id]).filter((ship): ship is ShipInstance => !!ship);
  const wingPilots = wingShips
    .map(ship => (ship.assignedPilotId ? pilots[ship.assignedPilotId] : undefined))
    .filter((pilot): pilot is NonNullable<typeof pilot> => !!pilot);
  const inWing = new Set(fleet.wings.flatMap(candidate => candidate.shipIds));
  const unassigned = fleet.shipIds.map(id => ships[id]).filter((ship): ship is ShipInstance => !!ship && !inWing.has(ship.id));

  return (
    <div className="flex flex-col gap-4 border-t border-surface-600/40 px-3.5 pb-4 pt-3" data-tutorial-anchor={focused ? 'fleet-wing-detail' : undefined}>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 font-ui text-ui-xs text-ink-muted">A {WING_LABEL[wing.type].toLowerCase()} wing {WING_TYPES.find(type => type.value === wing.type)?.purpose}.</p>
        <WingName fleetId={fleet.id} wing={wing} />
      </div>

      <DetailSection title="Ships" trailing={`${wingShips.length} in wing`}>
        {wingShips.length === 0 && unassigned.length === 0 && <QuietNote>Every ship in this fleet is already in another wing. Open that wing to move one here.</QuietNote>}
        <ul className="flex flex-col gap-1.5">
          {wingShips.map(ship => {
            const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
            return (
              <li key={ship.id} className="flex items-center gap-2.5 font-ui text-ui-sm">
                {hull && <HullGlyph shipClass={hull.shipClass} status="active" size={30} />}
                <span className="min-w-0 flex-1 truncate text-ink-strong">{shipName(ship)}</span>
                <SelectField
                  label={`Wing for ${shipName(ship)}`}
                  value={wing.id}
                  emptyLabel="Take out of wing"
                  options={fleet.wings.map(option => ({ value: option.id, label: option.name }))}
                  onChange={value => assignShip(fleet.id, ship.id, value || null)}
                  disabled={wing.isDispatched}
                />
              </li>
            );
          })}
          {unassigned.map(ship => {
            const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
            return (
              <li key={ship.id} className="flex items-center gap-2.5 font-ui text-ui-sm">
                {hull && <HullGlyph shipClass={hull.shipClass} status="idle" size={30} />}
                <span className="min-w-0 flex-1 truncate text-ink-muted">{shipName(ship)} <span className="text-ui-2xs">· not in a wing</span></span>
                <ActionButton size="sm" disabled={wing.isDispatched} onClick={() => assignShip(fleet.id, ship.id, wing.id)}>Add here</ActionButton>
              </li>
            );
          })}
        </ul>
      </DetailSection>

      <DetailSection title="Wing commander">
        {wingPilots.length === 0 ? (
          <p className="font-ui text-ui-xs text-ink-muted">Crew a ship in this wing to pick a commander. Their bonuses apply only to this wing.</p>
        ) : (
          <SelectField
            label={`${wing.name} commander`}
            value={wing.commanderId ?? ''}
            emptyLabel="No commander"
            options={wingPilots.map(pilot => ({ value: pilot.id, label: pilot.name }))}
            onChange={value => designate(fleet.id, wing.id, value || null)}
            className="self-start"
          />
        )}
      </DetailSection>

      {wing.type === 'hauling' && <HaulingDetails fleet={fleet} wing={wing} state={state} />}

      <ActionButton size="sm" tone="danger" className="self-start" disabled={wing.isDispatched} onClick={() => deleteWing(fleet.id, wing.id)}>
        {wing.isDispatched ? 'Wing is out on a run' : 'Remove wing'}
      </ActionButton>
    </div>
  );
}

function WingRow({ fleet, wing, state, expanded, focused, onToggle }: { fleet: PlayerFleet; wing: FleetWing; state: GameState; expanded: boolean; focused: boolean; onToggle: () => void }) {
  const systemName = useSystemName();
  const activity = describeWingActivity(state, fleet, wing, systemName);
  const ships = state.systems.fleet.ships;
  const commander = wing.commanderId ? state.systems.fleet.pilots[wing.commanderId] : null;
  const awayAt = wing.isDispatched ? getWingCurrentSystemId(fleet, wing, ships) : null;
  const firstShip = wing.shipIds.map(id => ships[id]).find(Boolean);
  const firstHull = firstShip ? HULL_DEFINITIONS[firstShip.shipDefinitionId] : null;
  return (
    <RosterRow expanded={expanded}>
      <RosterRowButton expanded={expanded} onToggle={onToggle}>
        {firstHull ? <HullGlyph shipClass={firstHull.shipClass} status={ACTIVITY_TONE_STATUS[activity.tone]} size={34} label={hullLabel(firstHull.shipClass)} /> : <span className="w-[34px]" />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-ui-sm font-semibold text-ink-strong">{wing.name}</span>
            <span className="shrink-0 text-ui-2xs text-ink-subtle">{WING_LABEL[wing.type]} · <span className="font-num">{wing.shipIds.length}</span> {wing.shipIds.length === 1 ? 'ship' : 'ships'}</span>
          </span>
          <span className="flex items-center gap-1.5 truncate text-ui-xs text-ink-muted">
            <StatusDot status={ACTIVITY_TONE_STATUS[activity.tone]} />
            {activity.shortLabel}
            {awayAt ? ` · at ${systemName(awayAt)}` : ''}
            {commander ? ` · led by ${commander.name}` : ''}
          </span>
        </span>
      </RosterRowButton>
      {expanded && <WingDetail fleet={fleet} wing={wing} state={state} focused={focused} />}
    </RosterRow>
  );
}

/** <summary>The Wings tab of a fleet's setup: each wing as a row that opens to its ships, commander and hauling settings, plus adding new wings.</summary> */
export function FleetWingsView({ fleetId, focusWingId, selectedWingId, onSelectedWingChange }: {
  fleetId: string;
  focusWingId: string | null;
  selectedWingId: string | null;
  onSelectedWingChange: (wingId: string | null) => void;
}) {
  const state = useGameStore(s => s.state);
  const createWing = useGameStore(s => s.createFleetWing);
  const fleet = state.systems.fleet.fleets[fleetId];
  const wingIds = fleet?.wings.map(wing => wing.id).join(',') ?? '';

  useEffect(() => {
    if (focusWingId && wingIds.split(',').includes(focusWingId)) onSelectedWingChange(focusWingId);
  }, [focusWingId, wingIds, onSelectedWingChange]);

  if (!fleet) return null;
  const inWing = new Set(fleet.wings.flatMap(wing => wing.shipIds));
  const idleShips = fleet.shipIds.filter(id => !inWing.has(id)).length;

  const addWing = (type: WingType) => {
    const count = fleet.wings.filter(wing => wing.type === type).length;
    if (createWing(fleet.id, type, `${WING_LABEL[type]} wing ${count + 1}`)) {
      const wings = useGameStore.getState().state.systems.fleet.fleets[fleet.id]?.wings ?? [];
      const created = wings[wings.length - 1];
      if (created) onSelectedWingChange(created.id);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {idleShips > 0 && (
        <QuietNote tone="warn">
          {idleShips} {idleShips === 1 ? 'ship isn’t' : 'ships aren’t'} in a wing and won’t mine, haul or fight until you add {idleShips === 1 ? 'it' : 'them'} to one.
        </QuietNote>
      )}
      {fleet.wings.length === 0 ? (
        <QuietNote>No wings yet. Wings split a fleet into groups that mine, haul, fight and scan at the same time.</QuietNote>
      ) : (
        <div className="flex flex-col gap-2">
          {fleet.wings.map(wing => (
            <WingRow
              key={wing.id}
              fleet={fleet}
              wing={wing}
              state={state}
              expanded={selectedWingId === wing.id}
              focused={focusWingId === wing.id}
              onToggle={() => onSelectedWingChange(selectedWingId === wing.id ? null : wing.id)}
            />
          ))}
        </div>
      )}
      <DetailSection title="Add a wing">
        <div className="flex flex-wrap gap-1.5">
          {WING_TYPES.map(type => (
            <ActionButton key={type.value} size="sm" title={`A ${type.label.toLowerCase()} wing ${type.purpose}`} onClick={() => addWing(type.value)}>
              + {type.label}
            </ActionButton>
          ))}
        </div>
      </DetailSection>
    </div>
  );
}
