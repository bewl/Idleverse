import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { GameState, ShipInstance } from '@/types/game.types';
import { HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { canPilotFlyShip } from '@/game/systems/fleet/pilot.logic';
import { GameDropdown, type DropdownOption } from '@/ui/components/GameDropdown';
import { AssignHull } from '@/ui/features/fleets/AssignHull';
import { PilotPortrait } from '@/ui/features/fleets/PilotPortrait';
import { useSystemName } from '@/ui/features/fleets/fleetsView';
import { DetailSection, MiniStat, PillChoice, RosterRow, RosterRowButton } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, HullGlyph, IconButton, Meter, hullLabel, type Status } from '@/ui/primitives';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const SLOTS = ['high', 'mid', 'low'] as const;
const SLOT_LABEL: Record<(typeof SLOTS)[number], string> = { high: 'High', mid: 'Mid', low: 'Low' };

const ACTIVITY_OPTIONS = [
  { value: 'idle' as const, label: 'Idle' },
  { value: 'mining' as const, label: 'Mining' },
  { value: 'hauling' as const, label: 'Hauling' },
];

const ACTIVITY_LABEL: Record<ShipInstance['activity'], string> = {
  idle: 'Idle',
  mining: 'Mining',
  hauling: 'Hauling',
  transport: 'Transport',
};

function shipStatus(ship: ShipInstance): Status {
  if (ship.hullDamage >= 80) return 'danger';
  if (!ship.assignedPilotId) return 'idle';
  return ship.activity === 'idle' ? 'done' : 'active';
}

function effectLabel(key: string, value: number): string {
  return `${key.replace(/-/g, ' ')} +${Math.round(value * 100)}%`;
}

function Fitting({ ship, state }: { ship: ShipInstance; state: GameState }) {
  const fitModule = useGameStore(s => s.fitModule);
  const removeModule = useGameStore(s => s.removeModule);
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  if (!hull) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {SLOTS.map(slot => {
        const max = hull.moduleSlots[slot];
        if (max === 0) return null;
        const options: DropdownOption[] = Object.values(MODULE_DEFINITIONS)
          .filter(module => module.slotType === slot && (state.resources[module.id] ?? 0) > 0)
          .map(module => ({
            value: module.id,
            label: module.name,
            description: module.description,
            meta: `${Math.floor(state.resources[module.id] ?? 0)} in stock`,
            keywords: [module.id, module.name, ...Object.keys(module.effects)],
          }));
        return (
          <div key={slot} className="flex items-start gap-2">
            <span className="w-9 shrink-0 pt-1.5 font-ui text-ui-2xs uppercase tracking-wider text-ink-subtle">{SLOT_LABEL[slot]}</span>
            <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
              {Array.from({ length: max }, (_, index) => {
                const moduleId = ship.fittedModules[slot][index];
                if (moduleId) {
                  const module = MODULE_DEFINITIONS[moduleId];
                  return (
                    <span key={index} className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-violet-400/30 bg-violet-400/[0.07] pl-2.5 font-ui text-ui-xs text-violet-100" title={module ? Object.entries(module.effects).map(([key, value]) => effectLabel(key, value)).join(', ') : undefined}>
                      {module?.name ?? moduleId}
                      <IconButton label={`Remove ${module?.name ?? moduleId}`} onClick={() => removeModule(ship.id, slot, index)}>
                        <CloseIcon />
                      </IconButton>
                    </span>
                  );
                }
                if (options.length === 0) {
                  return <span key={index} className="inline-flex min-h-[30px] min-w-[96px] items-center rounded-lg border border-dashed border-surface-600 px-2.5 font-ui text-ui-xs text-ink-subtle">Empty</span>;
                }
                return (
                  <div key={index} className="min-w-[150px]">
                    <GameDropdown
                      value=""
                      options={options}
                      onChange={value => { if (value) fitModule(ship.id, slot, value); }}
                      placeholder="Fit a module"
                      searchPlaceholder={`Find a ${SLOT_LABEL[slot].toLowerCase()} slot module`}
                      size="compact"
                      menuWidth={320}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PilotSeat({ ship, state }: { ship: ShipInstance; state: GameState }) {
  const assignPilot = useGameStore(s => s.assignPilotToShip);
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const pilot = ship.assignedPilotId ? state.systems.fleet.pilots[ship.assignedPilotId] : null;
  if (pilot) {
    return (
      <div className="flex items-center gap-2.5 font-ui text-ui-sm">
        <PilotPortrait seed={pilot.portraitSeed} size={26} />
        <span className="min-w-0 flex-1 truncate font-semibold text-ink-strong">{pilot.name}</span>
        <ActionButton size="sm" tone="ghost" onClick={() => assignPilot(pilot.id, null)}>Remove pilot</ActionButton>
      </div>
    );
  }
  const requirement = hull?.requiredPilotSkill;
  const candidates = Object.values(state.systems.fleet.pilots).filter(candidate => !candidate.assignedShipId && canPilotFlyShip(candidate, requirement));
  return (
    <div className="flex flex-col gap-1.5">
      {requirement && (
        <p className="font-ui text-ui-xs text-ink-muted">
          Needs {SKILL_DEFINITIONS[requirement.skillId]?.name ?? requirement.skillId} {ROMAN[requirement.minLevel]}
        </p>
      )}
      {candidates.length === 0 ? (
        <p className="font-ui text-ui-xs text-amber-300">No free pilot can fly this hull yet.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {candidates.map(candidate => (
            <ActionButton key={candidate.id} size="sm" onClick={() => assignPilot(candidate.id, ship.id)} icon={<PilotPortrait seed={candidate.portraitSeed} size={16} />}>
              {candidate.name}
            </ActionButton>
          ))}
        </div>
      )}
    </div>
  );
}

function FleetMembership({ ship, state }: { ship: ShipInstance; state: GameState }) {
  const removeFromFleet = useGameStore(s => s.removeShipFromFleet);
  const fleet = ship.fleetId ? state.systems.fleet.fleets[ship.fleetId] : null;
  if (fleet) {
    return (
      <div className="flex items-center gap-2 font-ui text-ui-sm">
        <span className="min-w-0 flex-1 truncate text-ink">In <span className="font-semibold text-ink-strong">{fleet.name}</span></span>
        {fleet.fleetOrder === null && <ActionButton size="sm" tone="ghost" onClick={() => removeFromFleet(fleet.id, ship.id)}>Move to reserve</ActionButton>}
      </div>
    );
  }
  return (
    <AssignHull
      ship={ship}
      buttonClassName="inline-flex min-h-[32px] items-center self-start rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-3 font-ui text-ui-xs font-medium text-cyan-100 transition-colors hover:border-cyan-300 hover:bg-cyan-500/20"
      buttonTitle="Add this hull to a fleet or wing"
    >
      Add to a fleet
    </AssignHull>
  );
}

function ShipDetail({ ship, state }: { ship: ShipInstance; state: GameState }) {
  const setActivity = useGameStore(s => s.setShipActivity);
  const repairShip = useGameStore(s => s.repairShip);
  const recallShip = useGameStore(s => s.recallShip);
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const integrity = Math.max(0, 100 - ship.hullDamage);
  const hullPlates = state.resources['hull-plate'] ?? 0;

  return (
    <div className="flex flex-col gap-4 border-t border-surface-600/40 px-3.5 pb-4 pt-3">
      {hull && <p className="font-ui text-ui-xs leading-relaxed text-ink-muted">{hull.description}</p>}
      {hull && (
        <div className="grid grid-cols-4 gap-2">
          <MiniStat label="Mining" value={`${hull.baseMiningBonus.toFixed(1)}×`} tone="text-cyan-300" />
          <MiniStat label="Cargo" value={`${hull.baseCargoMultiplier.toFixed(1)}×`} tone="text-amber-300" />
          <MiniStat label="Combat" value={hull.baseCombatRating.toFixed(1)} tone="text-rose-300" />
          <MiniStat label="Warp" value={`+${Math.round(hull.warpSpeedBonus * 100)}%`} tone="text-emerald-300" />
        </div>
      )}

      <DetailSection title="Pilot">
        <PilotSeat ship={ship} state={state} />
      </DetailSection>

      <DetailSection title="Task" trailing={ship.assignedPilotId ? undefined : 'needs a pilot'}>
        <PillChoice
          label={`${ship.customName ?? hull?.name ?? ship.id} task`}
          options={ACTIVITY_OPTIONS}
          value={ship.activity === 'transport' ? null : ship.activity}
          onChange={activity => setActivity(ship.id, activity)}
          disabled={!ship.assignedPilotId}
        />
      </DetailSection>

      <DetailSection title="Fleet">
        <FleetMembership ship={ship} state={state} />
      </DetailSection>

      <DetailSection title="Fitting">
        <Fitting ship={ship} state={state} />
      </DetailSection>

      {ship.hullDamage > 0 && (
        <DetailSection title="Hull" trailing={ship.hullDamage >= 80 ? 'offline until repaired' : undefined}>
          <Meter value={integrity / 100} label="Hull integrity" status={ship.hullDamage >= 50 ? 'danger' : 'pending'} size="md" showValue />
          {hullPlates >= 1 ? (
            <ActionButton size="sm" className="self-start" onClick={() => repairShip(ship.id)}>Repair with 1 hull plate</ActionButton>
          ) : (
            <p className="font-ui text-ui-xs text-ink-muted">No hull plates. The hull mends slowly while idle.</p>
          )}
        </DetailSection>
      )}

      {ship.activity === 'idle' && (
        <ActionButton size="sm" tone="danger" className="self-start" onClick={() => recallShip(ship.id)}>Return hull to hangar</ActionButton>
      )}
    </div>
  );
}

function ShipRow({ ship, state, expanded, onToggle }: { ship: ShipInstance; state: GameState; expanded: boolean; onToggle: () => void }) {
  const systemName = useSystemName();
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const pilot = ship.assignedPilotId ? state.systems.fleet.pilots[ship.assignedPilotId] : null;
  const fleet = ship.fleetId ? state.systems.fleet.fleets[ship.fleetId] : null;
  const integrity = Math.max(0, 100 - ship.hullDamage);
  const status = shipStatus(ship);
  return (
    <RosterRow expanded={expanded}>
      <RosterRowButton expanded={expanded} onToggle={onToggle}>
        {hull ? <HullGlyph shipClass={hull.shipClass} status={status} size={38} /> : <span className="w-[38px]" />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-ui-sm font-semibold text-ink-strong">{ship.customName ?? hull?.name ?? ship.shipDefinitionId}</span>
            {hull && <span className="shrink-0 text-ui-2xs text-ink-subtle">{hullLabel(hull.shipClass)}</span>}
          </span>
          <span className="truncate text-ui-xs text-ink-muted">
            {pilot ? pilot.name : <span className="text-amber-300">No pilot</span>} · {ACTIVITY_LABEL[ship.activity]} · {systemName(ship.systemId)}
          </span>
        </span>
        <span className="hidden w-28 shrink-0 flex-col items-end gap-1 sm:flex">
          <span className="max-w-full truncate text-ui-2xs text-ink-subtle">{fleet ? fleet.name : 'Reserve'}</span>
          {ship.hullDamage > 0 && <Meter className="w-full" value={integrity / 100} label="Hull integrity" status={ship.hullDamage >= 50 ? 'danger' : 'pending'} />}
        </span>
      </RosterRowButton>
      {expanded && <ShipDetail ship={ship} state={state} />}
    </RosterRow>
  );
}

/** <summary>All deployed ships, grouped by fleet with the reserve last, each opening to pilot, task, fleet, fitting and repair controls.</summary> */
export function ShipsView({ expandedId, onToggle }: { expandedId: string | null; onToggle: (id: string) => void }) {
  const state = useGameStore(s => s.state);
  const groups = useMemo(() => {
    const ships = Object.values(state.systems.fleet.ships);
    const byFleet = Object.values(state.systems.fleet.fleets)
      .map(fleet => ({ id: fleet.id, name: fleet.name, ships: ships.filter(ship => ship.fleetId === fleet.id) }))
      .filter(group => group.ships.length > 0);
    const reserve = ships.filter(ship => !ship.fleetId);
    return reserve.length > 0 ? [...byFleet, { id: 'reserve', name: 'Reserve', ships: reserve }] : byFleet;
  }, [state.systems.fleet.ships, state.systems.fleet.fleets]);

  if (groups.length === 0) {
    return (
      <div className="p-4">
        <p className="rounded-xl border border-dashed border-surface-600 p-4 font-ui text-ui-sm text-ink-muted">No ships deployed. Build a hull in Industry, then deploy it from the Hangar tab.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 p-4">
      {groups.map(group => (
        <section key={group.id} aria-label={group.name} className="flex flex-col gap-2">
          <h3 className="flex items-baseline gap-2 px-0.5 font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">
            {group.name}
            <span className="font-num">{group.ships.length}</span>
          </h3>
          {group.ships.map(ship => (
            <ShipRow key={ship.id} ship={ship} state={state} expanded={expandedId === ship.id} onToggle={() => onToggle(ship.id)} />
          ))}
        </section>
      ))}
    </div>
  );
}
