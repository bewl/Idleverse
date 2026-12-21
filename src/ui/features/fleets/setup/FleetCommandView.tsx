import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { FleetDoctrine, GameState, PilotInstance, PlayerFleet, ShipInstance, ShipRole } from '@/types/game.types';
import { DOCTRINE_DEFINITIONS, HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { getDoctrineRequirementsMet, suggestDoctrine } from '@/game/systems/fleet/fleet.logic';
import { COMMANDER_BONUS_LABELS, COMMANDER_SKILL_DEFINITIONS } from '@/game/systems/fleet/commander.config';
import { commanderSkillEtaSeconds, commanderSkillTrainingSeconds } from '@/game/systems/fleet/commander.logic';
import { hasDispatchedHaulingWing } from '@/game/systems/fleet/wings.logic';
import { formatTrainingEta } from '@/game/systems/skills/skills.logic';
import { splitIconLabel } from '@/ui/components/ThemedIcon';
import { useSystemName } from '@/ui/features/fleets/fleetsView';
import { PilotPortrait } from '@/ui/features/fleets/PilotPortrait';
import { DetailSection, LevelBoxes, PillChoice, QuietNote } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, HullGlyph, IconButton, Meter, StatusChip, cx } from '@/ui/primitives';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

const ROLE_OPTIONS: ReadonlyArray<{ value: ShipRole; label: string }> = [
  { value: 'tank', label: 'Tank' },
  { value: 'dps', label: 'Damage' },
  { value: 'support', label: 'Support' },
  { value: 'scout', label: 'Scout' },
  { value: 'unassigned', label: 'None' },
];

const ROLE_NAME: Record<ShipRole, string> = { tank: 'tank', dps: 'damage', support: 'support', scout: 'scout', unassigned: 'any' };

function shipName(ship: ShipInstance): string {
  return ship.customName ?? HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? ship.id;
}

function fleetShips(fleet: PlayerFleet, state: GameState): ShipInstance[] {
  return fleet.shipIds.map(id => state.systems.fleet.ships[id]).filter((ship): ship is ShipInstance => !!ship);
}

function commanderBonuses(commander: PilotInstance): Array<{ key: string; label: string; value: number }> {
  return Object.keys(COMMANDER_BONUS_LABELS)
    .map(key => {
      const value = Object.values(COMMANDER_SKILL_DEFINITIONS).reduce((sum, definition) => {
        const effect = definition.effectPerLevel.find(entry => entry.key === key);
        return sum + (effect ? effect.value * (commander.commandSkills?.levels[definition.id] ?? 0) : 0);
      }, 0);
      return { key, label: splitIconLabel(COMMANDER_BONUS_LABELS[key]).text, value };
    })
    .filter(bonus => bonus.value > 0);
}

function CommanderTraining({ commander }: { commander: PilotInstance }) {
  const queueSkill = useGameStore(s => s.queueCommanderSkill);
  const removeSkill = useGameStore(s => s.removeCommanderSkillFromQueue);
  const skills = commander.commandSkills;
  const activeId = skills?.activeSkillId ?? null;
  const activeLevel = activeId ? Math.min(5, (skills.levels[activeId] ?? 0) + 1) as 1 | 2 | 3 | 4 | 5 : null;
  const activeTotal = activeLevel ? commanderSkillTrainingSeconds(activeLevel) : 0;
  const activeRemaining = Math.max(0, activeTotal - (skills?.activeProgress ?? 0));
  const queue = skills?.queue ?? [];
  const firstWaiting = activeId && queue[0]?.skillId === activeId ? 1 : 0;
  const waiting = queue.map((entry, index) => ({ entry, index })).slice(firstWaiting);

  return (
    <div className="flex flex-col gap-3">
      {activeId && activeLevel && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-cyan-400/25 bg-cyan-400/[0.06] px-3 py-2">
          <div className="flex items-baseline font-ui text-ui-sm">
            <span className="min-w-0 flex-1 truncate text-ink-strong">{COMMANDER_SKILL_DEFINITIONS[activeId]?.name ?? activeId} {ROMAN[activeLevel]}</span>
            <span className="font-num text-ui-xs text-cyan-300">{formatTrainingEta(activeRemaining)}</span>
          </div>
          <Meter value={activeTotal > 0 ? 1 - activeRemaining / activeTotal : 0} label="Command training progress" />
        </div>
      )}
      {waiting.length > 0 && (
        <ol className="flex flex-col gap-1">
          {waiting.map(({ entry, index }) => (
            <li key={`${entry.skillId}-${entry.targetLevel}-${index}`} className="flex items-center gap-2 rounded-lg border border-surface-600/50 px-2.5 py-1 font-ui text-ui-sm">
              <span className="min-w-0 flex-1 truncate text-ink">{COMMANDER_SKILL_DEFINITIONS[entry.skillId]?.name ?? entry.skillId} {ROMAN[entry.targetLevel]}</span>
              <span className="font-num text-ui-xs text-ink-muted">{formatTrainingEta(commanderSkillEtaSeconds(commander, entry.skillId, entry.targetLevel))}</span>
              <IconButton label="Remove from command training" onClick={() => removeSkill(commander.id, index)}>
                <CloseIcon />
              </IconButton>
            </li>
          ))}
        </ol>
      )}
      <ul className="flex flex-col gap-1.5">
        {Object.values(COMMANDER_SKILL_DEFINITIONS).map(definition => {
          const level = skills?.levels[definition.id] ?? 0;
          const planned = queue.filter(entry => entry.skillId === definition.id).reduce((highest, entry) => Math.max(highest, entry.targetLevel), level);
          const next = Math.min(5, planned + 1) as 1 | 2 | 3 | 4 | 5;
          return (
            <li key={definition.id} className="flex items-center gap-2.5 font-ui text-ui-xs">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-ui-sm text-ink-strong">{definition.name}</span>
                <span className="truncate text-ink-subtle">{definition.description}</span>
              </span>
              <LevelBoxes level={level} training={activeId === definition.id ? level + 1 : null} label={definition.name} />
              {planned < 5 ? (
                <ActionButton size="sm" onClick={() => queueSkill(commander.id, definition.id, next)}>
                  {`Train ${ROMAN[next]}`}
                </ActionButton>
              ) : (
                <span className="w-16 text-right text-ink-subtle">{level >= 5 ? 'Maxed' : 'Planned'}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CommanderSection({ fleet, state }: { fleet: PlayerFleet; state: GameState }) {
  const designate = useGameStore(s => s.designateFleetCommander);
  const pilots = state.systems.fleet.pilots;
  const commander = fleet.commanderId ? pilots[fleet.commanderId] ?? null : null;
  const candidates = fleetShips(fleet, state)
    .map(ship => (ship.assignedPilotId ? pilots[ship.assignedPilotId] : undefined))
    .filter((pilot): pilot is PilotInstance => !!pilot);

  if (!commander) {
    return (
      <DetailSection title="Fleet commander">
        <p className="font-ui text-ui-xs text-ink-muted">A commander trains command skills that boost the whole fleet.</p>
        {candidates.length === 0 ? (
          <QuietNote>Crew a ship in this fleet first; commanders come from its pilots.</QuietNote>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {candidates.map(pilot => (
              <ActionButton key={pilot.id} size="sm" icon={<PilotPortrait seed={pilot.portraitSeed} size={16} />} onClick={() => designate(fleet.id, pilot.id)}>
                {pilot.name}
              </ActionButton>
            ))}
          </div>
        )}
      </DetailSection>
    );
  }

  const bonuses = commanderBonuses(commander);
  return (
    <DetailSection title="Fleet commander">
      <div className="flex items-center gap-3">
        <PilotPortrait seed={commander.portraitSeed} size={36} />
        <span className="min-w-0 flex-1 truncate font-ui text-ui-sm font-semibold text-ink-strong">{commander.name}</span>
        <ActionButton size="sm" tone="ghost" onClick={() => designate(fleet.id, null)}>Replace</ActionButton>
      </div>
      {bonuses.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {bonuses.map(bonus => (
            <StatusChip key={bonus.key} status="done">{bonus.label} +{Math.round(bonus.value * 100)}%</StatusChip>
          ))}
        </div>
      ) : (
        <p className="font-ui text-ui-xs text-ink-muted">No command bonuses yet. Train a command skill below.</p>
      )}
      <CommanderTraining commander={commander} />
    </DetailSection>
  );
}

function DoctrineSection({ fleet, state }: { fleet: PlayerFleet; state: GameState }) {
  const setDoctrine = useGameStore(s => s.setFleetDoctrine);
  const ships = fleetShips(fleet, state);
  const current = fleet.doctrine ?? 'balanced';
  const suggested = suggestDoctrine(ships);
  const moving = fleet.fleetOrder !== null;
  return (
    <DetailSection title="Doctrine" trailing={moving ? 'locked while moving' : undefined}>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {(Object.keys(DOCTRINE_DEFINITIONS) as FleetDoctrine[]).map(doctrine => {
          const definition = DOCTRINE_DEFINITIONS[doctrine];
          const met = getDoctrineRequirementsMet(doctrine, ships);
          const selected = doctrine === current;
          return (
            <button
              key={doctrine}
              type="button"
              aria-pressed={selected}
              disabled={moving}
              onClick={() => setDoctrine(fleet.id, doctrine)}
              className={cx(
                'flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left font-ui transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                selected ? 'border-cyan-400/45 bg-cyan-400/[0.08]' : 'border-surface-600/50 bg-surface-900/40 hover:border-slate-500/60',
              )}
            >
              <span className="flex items-center gap-2">
                <span className="text-ui-sm font-semibold text-ink-strong">{definition.label}</span>
                {doctrine === suggested && !selected && <span className="text-ui-2xs font-semibold text-emerald-300">Suggested</span>}
              </span>
              <span className="text-ui-2xs text-ink-muted">{definition.description}</span>
              {!met && definition.requires && <span className="text-ui-2xs text-amber-300">Needs a {ROLE_NAME[definition.requires as ShipRole] ?? definition.requires} ship</span>}
            </button>
          );
        })}
      </div>
    </DetailSection>
  );
}

function ShipsSection({ fleet, state }: { fleet: PlayerFleet; state: GameState }) {
  const setRole = useGameStore(s => s.setShipRole);
  const addShip = useGameStore(s => s.addShipToFleet);
  const removeShip = useGameStore(s => s.removeShipFromFleet);
  const ships = fleetShips(fleet, state);
  const stationary = fleet.fleetOrder === null;
  const joinable = Object.values(state.systems.fleet.ships).filter(ship => ship.fleetId === null && ship.systemId === fleet.currentSystemId);
  const canAdd = stationary && !hasDispatchedHaulingWing(fleet);

  return (
    <DetailSection title="Ships and combat roles" trailing={`${ships.length} ${ships.length === 1 ? 'ship' : 'ships'}`}>
      {ships.length === 0 && <QuietNote>No ships in this fleet.</QuietNote>}
      <ul className="flex flex-col gap-3">
        {ships.map(ship => {
          const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
          return (
            <li key={ship.id} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2.5 font-ui text-ui-sm">
                {hull && <HullGlyph shipClass={hull.shipClass} status="active" size={30} />}
                <span className="min-w-0 flex-1 truncate text-ink-strong">{shipName(ship)}</span>
                {ship.hullDamage > 0 && <span className="font-num text-ui-2xs text-amber-300">hull {Math.round(100 - ship.hullDamage)}%</span>}
                {stationary && <ActionButton size="sm" tone="ghost" onClick={() => removeShip(fleet.id, ship.id)}>To reserve</ActionButton>}
              </div>
              <PillChoice label={`${shipName(ship)} combat role`} options={ROLE_OPTIONS} value={ship.role} onChange={role => setRole(ship.id, role)} />
            </li>
          );
        })}
      </ul>
      {canAdd && joinable.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          <span className="font-ui text-ui-xs text-ink-muted">Reserve hulls here can join:</span>
          <div className="flex flex-wrap gap-1.5">
            {joinable.map(ship => (
              <ActionButton key={ship.id} size="sm" onClick={() => addShip(fleet.id, ship.id)}>+ {shipName(ship)}</ActionButton>
            ))}
          </div>
        </div>
      )}
    </DetailSection>
  );
}

function FleetAdmin({ fleet, state, onDisbanded }: { fleet: PlayerFleet; state: GameState; onDisbanded: () => void }) {
  const moveFleet = useGameStore(s => s.movePlayerFleet);
  const disband = useGameStore(s => s.disbandPlayerFleet);
  const systemName = useSystemName();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const order = Object.keys(state.systems.fleet.fleets);
  const index = order.indexOf(fleet.id);
  const dispatched = fleet.wings.filter(wing => wing.isDispatched).length;
  const blocked = fleet.fleetOrder
    ? 'The fleet is moving. Stop it first.'
    : dispatched > 0
      ? 'A hauling wing is out on a run. Wait for it to return.'
      : null;

  const confirm = () => {
    if (blocked) return;
    if (disband(fleet.id)) onDisbanded();
    else setError('The game refused to disband this fleet. Make sure it is stationary with every wing home.');
  };

  return (
    <DetailSection title="Fleet">
      {order.length > 1 && (
        <div className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
          <span className="flex-1">Position <span className="font-num text-ink">{index + 1}</span> of <span className="font-num text-ink">{order.length}</span> in the list</span>
          <ActionButton size="sm" tone="ghost" disabled={index <= 0} onClick={() => moveFleet(fleet.id, 'up')}>Move up</ActionButton>
          <ActionButton size="sm" tone="ghost" disabled={index >= order.length - 1} onClick={() => moveFleet(fleet.id, 'down')}>Move down</ActionButton>
        </div>
      )}
      {!confirming ? (
        <ActionButton size="sm" tone="danger" className="self-start" onClick={() => { setConfirming(true); setError(null); }}>Disband fleet</ActionButton>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-rose-400/35 bg-rose-400/[0.05] p-3.5">
          <p className="font-ui text-ui-sm text-ink-strong">Disband {fleet.name}?</p>
          <p className="font-ui text-ui-xs text-ink-muted">
            {fleet.shipIds.length > 0
              ? `Its ${fleet.shipIds.length} ${fleet.shipIds.length === 1 ? 'ship goes' : 'ships go'} to the reserve in ${systemName(fleet.currentSystemId)}, and its ${fleet.wings.length} ${fleet.wings.length === 1 ? 'wing is' : 'wings are'} removed.`
              : 'The fleet has no ships, so nothing else changes.'}
          </p>
          {(blocked || error) && <p className="font-ui text-ui-xs text-amber-300">{blocked ?? error}</p>}
          <div className="flex gap-2">
            <ActionButton size="sm" tone="danger" disabled={!!blocked} onClick={confirm}>Disband</ActionButton>
            <ActionButton size="sm" tone="ghost" onClick={() => setConfirming(false)}>Keep fleet</ActionButton>
          </div>
        </div>
      )}
    </DetailSection>
  );
}

/** <summary>The Command tab of a fleet's setup: its commander and command training, doctrine, ship roles, list position and disbanding.</summary> */
export function FleetCommandView({ fleetId, onDisbanded }: { fleetId: string; onDisbanded: () => void }) {
  const state = useGameStore(s => s.state);
  const fleet = state.systems.fleet.fleets[fleetId];
  if (!fleet) return null;
  return (
    <div className="flex flex-col gap-5">
      <CommanderSection fleet={fleet} state={state} />
      <DoctrineSection fleet={fleet} state={state} />
      <ShipsSection fleet={fleet} state={state} />
      <FleetAdmin fleet={fleet} state={state} onDisbanded={onDisbanded} />
    </div>
  );
}
