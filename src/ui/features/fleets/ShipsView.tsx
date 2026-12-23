import { SLOT_NAME } from '@/game/words';
import { useMemo, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { GameState, ShipInstance } from '@/types/game.types';
import { HULL_DEFINITIONS, MODULE_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { PILOT_SKILLS } from '@/game/systems/fleet/pilotSkills.config';
import { canPilotFlyShip } from '@/game/systems/fleet/pilot.logic';
import { GameDropdown, type DropdownOption } from '@/ui/components/GameDropdown';
import { AssignHull } from '@/ui/features/fleets/AssignHull';
import { PilotPortrait } from '@/ui/features/fleets/PilotPortrait';
import { useSystemName } from '@/ui/features/fleets/fleetsView';
import { PillChoice, RowChevron } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, HullArt, IconButton, Meter, hullLabel } from '@/ui/primitives';

const SLOTS = ['high', 'mid', 'low'] as const;
const SLOT_LABEL: Record<(typeof SLOTS)[number], string> = SLOT_NAME;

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
            <span className="w-8 shrink-0 pt-1.5 font-ui text-ui-xs text-ink-muted">{SLOT_LABEL[slot]}</span>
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
                  return <span key={index} className="inline-flex min-h-[28px] w-20 items-center rounded-lg bg-slate-400/[0.08] px-2.5 font-ui text-ui-xs text-ink-subtle">Empty</span>;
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
  const needs = requirement ? `${PILOT_SKILLS[requirement.skillId]?.name ?? requirement.skillId} ${requirement.minLevel}` : null;
  const candidates = Object.values(state.systems.fleet.pilots).filter(candidate => !candidate.assignedShipId && canPilotFlyShip(candidate, requirement));
  if (candidates.length === 0) {
    return <p className="font-ui text-ui-sm text-amber-300">{needs ? `No free pilot has ${needs}` : 'No free pilot'}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {candidates.map(candidate => (
        <ActionButton key={candidate.id} size="sm" tone="tint" onClick={() => assignPilot(candidate.id, ship.id)} icon={<PilotPortrait seed={candidate.portraitSeed} size={16} />}>
          {candidate.name}
        </ActionButton>
      ))}
      {needs && <span className="font-ui text-ui-xs text-ink-subtle">needs {needs}</span>}
    </div>
  );
}

function FleetButton({ ship, state }: { ship: ShipInstance; state: GameState }) {
  const removeFromFleet = useGameStore(s => s.removeShipFromFleet);
  const fleet = ship.fleetId ? state.systems.fleet.fleets[ship.fleetId] : null;
  if (fleet) {
    if (fleet.fleetOrder !== null) return null;
    return <ActionButton tone="quiet" size="lg" onClick={() => removeFromFleet(fleet.id, ship.id)}>Move to reserve</ActionButton>;
  }
  return (
    <AssignHull
      ship={ship}
      buttonClassName="inline-flex min-h-[40px] items-center self-start rounded-lg bg-cyan-400 px-4 font-ui text-ui-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300"
      buttonTitle="Add this hull to a fleet or wing"
    >
      Add to a fleet
    </AssignHull>
  );
}

function DetailLine({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex items-start gap-2.5">
      <h4 className="w-[58px] shrink-0 pt-1 font-ui text-ui-sm font-medium text-ink-muted">{title}</h4>
      <div className="flex min-h-[28px] min-w-0 flex-1 flex-col justify-center">{children}</div>
    </section>
  );
}

function HullStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-ui text-ui-xs text-ink-muted">{label}</div>
      <div className="font-num text-ui-lg font-semibold text-ink-strong">{value}</div>
    </div>
  );
}

interface ShipCardProps {
  ship: ShipInstance;
  state: GameState;
  onToggle: () => void;
}

function shipNames(ship: ShipInstance): { name: string; className: string | null } {
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const name = ship.customName ?? hull?.name ?? ship.shipDefinitionId;
  const className = hull ? hullLabel(hull.shipClass) : null;
  return { name, className: className?.toLowerCase() === name.toLowerCase() ? null : className };
}

function CrewLine({ ship, state, place }: { ship: ShipInstance; state: GameState; place?: string }) {
  const pilot = ship.assignedPilotId ? state.systems.fleet.pilots[ship.assignedPilotId] : null;
  return (
    <>
      {pilot ? pilot.name : <span className="text-amber-300">No pilot</span>} · {ACTIVITY_LABEL[ship.activity]}
      {place && ` · ${place}`}
    </>
  );
}

function OpenShipCard({ ship, state, onToggle }: ShipCardProps) {
  const systemName = useSystemName();
  const setActivity = useGameStore(s => s.setShipActivity);
  const repairShip = useGameStore(s => s.repairShip);
  const recallShip = useGameStore(s => s.recallShip);
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const integrity = Math.max(0, 100 - ship.hullDamage);
  const hullPlates = state.resources['hull-plate'] ?? 0;
  const { name, className } = shipNames(ship);

  return (
    <article aria-label={name} className="overflow-hidden rounded-xl border border-cyan-400/40 bg-[#0a1322]">
      <button
        type="button"
        aria-expanded
        onClick={onToggle}
        title={hull?.description}
        className="fleet-stage block h-[216px] w-full text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400"
      >
        {hull && (
          <span aria-hidden="true" className="absolute bottom-2 right-4 flex h-[196px] w-[380px] max-w-[76%] items-center justify-end">
            <HullArt shipClass={hull.shipClass} width={380} className="h-auto max-h-full w-auto max-w-full" />
          </span>
        )}
        <span className="fleet-stage-shade" />
        <span className="absolute left-4 top-3 flex max-w-[52%] flex-col">
          <span className="truncate text-ui-xl font-bold text-ink-strong">{name}</span>
          {className && <span className="truncate text-ui-sm text-ink-muted">{className}</span>}
          <span className="truncate text-ui-sm text-ink-muted"><CrewLine ship={ship} state={state} /></span>
          <span className="truncate text-ui-sm text-ink-muted">{systemName(ship.systemId)}</span>
        </span>
        <span className="absolute right-4 top-4"><RowChevron open /></span>
      </button>

      <div className="flex flex-col gap-2.5 px-4 pb-4 pt-3">
        {hull && (
          <div className="grid grid-cols-4 border-b border-surface-600/40 pb-3">
            <HullStat label="Combat" value={String(hull.baseCombatRating)} />
            <HullStat label="Cargo" value={`${hull.baseCargoMultiplier.toFixed(1)}×`} />
            <HullStat label="Mining" value={`${hull.baseMiningBonus.toFixed(1)}×`} />
            <HullStat label="Warp" value={`+${Math.round(hull.warpSpeedBonus * 100)}%`} />
          </div>
        )}
        {ship.hullDamage > 0 && (
          <DetailLine title="Hull">
            <div className="flex items-center gap-3">
              <Meter className="flex-1" value={integrity / 100} label="Hull integrity" status={ship.hullDamage >= 50 ? 'danger' : 'pending'} size="md" showValue />
              {hullPlates >= 1 && <ActionButton size="sm" tone="tint" onClick={() => repairShip(ship.id)}>Repair with 1 hull plate</ActionButton>}
            </div>
            {(ship.hullDamage >= 80 || hullPlates < 1) && (
              <p className="font-ui text-ui-xs text-ink-muted">
                {[ship.hullDamage >= 80 ? 'Offline until repaired.' : '', hullPlates < 1 ? 'No hull plates. The hull mends slowly while idle.' : ''].filter(Boolean).join(' ')}
              </p>
            )}
          </DetailLine>
        )}
        <DetailLine title="Pilot">
          <PilotSeat ship={ship} state={state} />
        </DetailLine>
        <DetailLine title="Task">
          <div className="flex items-center gap-2">
            <PillChoice
              label={`${name} task`}
              options={ACTIVITY_OPTIONS}
              value={ship.activity === 'transport' ? null : ship.activity}
              onChange={activity => setActivity(ship.id, activity)}
              disabled={!ship.assignedPilotId}
            />
            {!ship.assignedPilotId && <span className="ml-auto font-ui text-ui-xs text-ink-muted">needs a pilot</span>}
          </div>
        </DetailLine>
        <DetailLine title="Fitting">
          <Fitting ship={ship} state={state} />
        </DetailLine>
        <div className="flex flex-wrap items-start gap-2 pt-1">
          <FleetButton ship={ship} state={state} />
          {ship.activity === 'idle' && <ActionButton tone="quietDanger" size="lg" onClick={() => recallShip(ship.id)}>Return hull to hangar</ActionButton>}
        </div>
      </div>
    </article>
  );
}

function ShipRow({ ship, state, onToggle }: ShipCardProps) {
  const systemName = useSystemName();
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  const integrity = Math.max(0, 100 - ship.hullDamage);
  const { name, className } = shipNames(ship);
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={onToggle}
      className="flex min-h-[62px] w-full items-center gap-2.5 rounded-xl bg-slate-400/[0.055] pl-1.5 pr-4 text-left font-ui transition-colors hover:bg-slate-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-400"
    >
      <span aria-hidden="true" className="flex w-[86px] shrink-0 items-center justify-center">{hull && <HullArt shipClass={hull.shipClass} width={62} />}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-ui-base font-semibold text-ink-strong">{name}</span>
          {className && <span className="shrink-0 text-ui-xs text-ink-subtle">{className}</span>}
        </span>
        <span className="truncate text-ui-xs text-ink-muted"><CrewLine ship={ship} state={state} place={systemName(ship.systemId)} /></span>
      </span>
      {ship.hullDamage > 0 && <Meter className="w-24 shrink-0" value={integrity / 100} label="Hull integrity" status={ship.hullDamage >= 50 ? 'danger' : 'pending'} showValue />}
      <RowChevron open={false} />
    </button>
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
    <div className="flex flex-col gap-4 px-4 pb-3.5 pt-0.5">
      {groups.map(group => (
        <section key={group.id} aria-label={group.name} className="flex flex-col gap-[7px]">
          <h3 className="flex items-baseline gap-2 px-0.5 font-ui text-ui-sm font-semibold text-ink-muted">
            {group.name}
            <span className="font-num text-ink-subtle">{group.ships.length}</span>
          </h3>
          {group.ships.map(ship => (
            expandedId === ship.id
              ? <OpenShipCard key={ship.id} ship={ship} state={state} onToggle={() => onToggle(ship.id)} />
              : <ShipRow key={ship.id} ship={ship} state={state} onToggle={() => onToggle(ship.id)} />
          ))}
        </section>
      ))}
    </div>
  );
}
