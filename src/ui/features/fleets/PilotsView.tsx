import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { GameState, PilotInstance, PilotTrainingFocus } from '@/types/game.types';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { canPilotFlyShip, getPilotCombatBonus, getPilotDisplayState, getPilotHaulingBonus, getPilotMiningBonus, pilotTrainingEta } from '@/game/systems/fleet/pilot.logic';
import { formatTrainingEta } from '@/game/systems/skills/skills.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { PilotPortrait } from '@/ui/features/fleets/PilotPortrait';
import { DetailSection, LevelBoxes, MiniStat, PillChoice, RosterRow, RosterRowButton } from '@/ui/features/fleets/rosterParts';
import { ActionButton, IconButton, CloseIcon, Meter, StatusDot, type Status } from '@/ui/primitives';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

const FOCUS_OPTIONS: ReadonlyArray<{ value: PilotTrainingFocus; label: string }> = [
  { value: 'balanced', label: 'Balanced' },
  { value: 'mining', label: 'Mining' },
  { value: 'hauling', label: 'Hauling' },
  { value: 'combat', label: 'Combat' },
  { value: 'exploration', label: 'Exploration' },
];

const PILOT_STATUS: Record<PilotInstance['status'], Status> = {
  active: 'active',
  docked: 'done',
  idle: 'idle',
  incapacitated: 'danger',
};

function skillName(skillId: string): string {
  return SKILL_DEFINITIONS[skillId]?.name ?? skillId;
}

function shipName(state: GameState, shipId: string | null): string | null {
  if (!shipId) return null;
  const ship = state.systems.fleet.ships[shipId];
  if (!ship) return null;
  return ship.customName ?? HULL_DEFINITIONS[ship.shipDefinitionId]?.name ?? ship.id;
}

function PilotName({ pilot }: { pilot: PilotInstance }) {
  const renamePilot = useGameStore(s => s.renamePilotCharacter);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const commit = () => {
    renamePilot(pilot.id, draft.trim() || pilot.name);
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        autoFocus
        aria-label="Pilot name"
        value={draft}
        maxLength={32}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') commit();
          if (event.key === 'Escape') setEditing(false);
        }}
        className="min-w-0 flex-1 rounded-md border border-surface-600 bg-surface-950 px-2 py-1 font-ui text-ui-sm text-ink-strong focus:border-cyan-400 focus:outline-none"
      />
    );
  }
  return (
    <ActionButton size="sm" tone="ghost" onClick={() => { setDraft(pilot.name); setEditing(true); }}>
      Rename
    </ActionButton>
  );
}

function ShipAssignment({ pilot, state }: { pilot: PilotInstance; state: GameState }) {
  const assignShip = useGameStore(s => s.assignPilotToShip);
  const current = shipName(state, pilot.assignedShipId);
  if (pilot.assignedShipId) {
    return (
      <div className="flex items-center gap-2 font-ui text-ui-sm">
        <span className="min-w-0 flex-1 truncate text-ink">Flying <span className="font-semibold text-ink-strong">{current}</span></span>
        <ActionButton size="sm" tone="ghost" onClick={() => assignShip(pilot.id, null)}>Step down</ActionButton>
      </div>
    );
  }
  const unpiloted = Object.values(state.systems.fleet.ships).filter(ship => !ship.assignedPilotId);
  const flyable = unpiloted.filter(ship => canPilotFlyShip(pilot, HULL_DEFINITIONS[ship.shipDefinitionId]?.requiredPilotSkill));
  if (flyable.length === 0) {
    return (
      <p className="font-ui text-ui-xs text-ink-muted">
        {unpiloted.length > 0 ? 'No open ship this pilot is trained to fly.' : 'Every ship already has a pilot.'}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {flyable.map(ship => (
        <ActionButton key={ship.id} size="sm" onClick={() => assignShip(pilot.id, ship.id)}>
          {shipName(state, ship.id)}
        </ActionButton>
      ))}
    </div>
  );
}

function PilotDetail({ pilot, state }: { pilot: PilotInstance; state: GameState }) {
  const setFocus = useGameStore(s => s.setPilotTrainingFocus);
  const removeFromQueue = useGameStore(s => s.removePilotSkillFromQueue);
  const trained = Object.entries(pilot.skills.levels).filter(([, level]) => level > 0);
  const activeId = pilot.skills.activeSkillId;
  const eta = pilotTrainingEta(pilot.skills);

  return (
    <div className="flex flex-col gap-4 border-t border-surface-600/40 px-3.5 pb-4 pt-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 font-ui text-ui-xs leading-relaxed text-ink-muted">{pilot.backstory}</p>
        <PilotName pilot={pilot} />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Mining" value={`+${Math.round(getPilotMiningBonus(pilot) * 100)}%`} tone="text-cyan-300" />
        <MiniStat label="Hauling" value={`+${Math.round(getPilotHaulingBonus(pilot) * 100)}%`} tone="text-amber-300" />
        <MiniStat label="Combat" value={`+${Math.round(getPilotCombatBonus(pilot) * 100)}%`} tone="text-rose-300" />
      </div>

      <DetailSection title="Ship">
        <ShipAssignment pilot={pilot} state={state} />
      </DetailSection>

      <DetailSection title="Training" trailing={eta > 0 ? `${formatTrainingEta(eta)} left` : undefined}>
        {!activeId && pilot.skills.queue.length === 0 ? (
          <p className="font-ui text-ui-xs text-ink-muted">Nothing queued. The pilot trains toward their focus when idle.</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {activeId && (
              <li className="flex items-center gap-2 rounded-lg border border-cyan-400/25 bg-cyan-400/[0.06] px-2.5 py-1.5 font-ui text-ui-sm">
                <StatusDot status="active" />
                <span className="min-w-0 flex-1 truncate text-ink-strong">{skillName(activeId)}</span>
                <span className="font-num text-ui-xs text-cyan-300">{formatTrainingEta(eta)}</span>
              </li>
            )}
            {pilot.skills.queue.map((entry, index) => (
              <li key={`${entry.skillId}-${entry.targetLevel}-${index}`} className="flex items-center gap-2 rounded-lg border border-surface-600/50 px-2.5 py-1 font-ui text-ui-sm">
                <StatusDot status="queued" />
                <span className="min-w-0 flex-1 truncate text-ink">{skillName(entry.skillId)} {ROMAN[entry.targetLevel]}</span>
                <IconButton label={`Remove ${skillName(entry.skillId)} ${ROMAN[entry.targetLevel]} from the queue`} onClick={() => removeFromQueue(pilot.id, index)}>
                  <CloseIcon />
                </IconButton>
              </li>
            ))}
          </ol>
        )}
      </DetailSection>

      <DetailSection title="Focus when idle">
        <PillChoice
          label={`${pilot.name} idle training focus`}
          options={FOCUS_OPTIONS}
          value={pilot.skills.idleTrainingFocus}
          onChange={focus => setFocus(pilot.id, pilot.skills.idleTrainingFocus === focus ? null : focus)}
        />
      </DetailSection>

      {trained.length > 0 && (
        <DetailSection title="Skills" trailing={`${trained.length} trained`}>
          <ul className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
            {trained.map(([skillId, level]) => (
              <li key={skillId} className="flex items-center gap-2 font-ui text-ui-xs">
                <span className="min-w-0 flex-1 truncate text-ink">{skillName(skillId)}</span>
                <LevelBoxes level={level} training={skillId === activeId ? level + 1 : null} label={skillName(skillId)} />
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      <dl className="grid grid-cols-3 gap-2 font-ui text-ui-xs">
        <div><dt className="text-ink-subtle">Ore mined</dt><dd className="font-num text-ink">{Math.round(pilot.stats.oreMinedTotal).toLocaleString()}</dd></div>
        <div><dt className="text-ink-subtle">Experience</dt><dd className="font-num text-ink">{Math.floor(pilot.experience).toLocaleString()}</dd></div>
        <div><dt className="text-ink-subtle">Wage</dt><dd className="font-num text-ink">{pilot.isPlayerPilot ? 'Director' : `${formatCredits(pilot.payrollPerDay)}/day`}</dd></div>
      </dl>
    </div>
  );
}

function PilotRow({ pilot, state, expanded, onToggle }: { pilot: PilotInstance; state: GameState; expanded: boolean; onToggle: () => void }) {
  const activeId = pilot.skills.activeSkillId;
  const ship = shipName(state, pilot.assignedShipId);
  return (
    <RosterRow expanded={expanded}>
      <RosterRowButton expanded={expanded} onToggle={onToggle}>
        <PilotPortrait seed={pilot.portraitSeed} size={34} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <StatusDot status={PILOT_STATUS[pilot.status]} />
            <span className="truncate text-ui-sm font-semibold text-ink-strong">{pilot.name}</span>
            {pilot.isPlayerPilot && <span className="shrink-0 text-ui-2xs font-semibold uppercase tracking-wider text-amber-300">Director</span>}
          </span>
          <span className="truncate text-ui-xs text-ink-muted">
            {getPilotDisplayState(pilot, state)}{ship ? ` · ${ship}` : ''}
          </span>
        </span>
        <span className="hidden w-28 shrink-0 flex-col items-end gap-1 sm:flex">
          {activeId ? (
            <span className="max-w-full truncate text-ui-2xs text-cyan-300">{skillName(activeId)} {ROMAN[(pilot.skills.levels[activeId] ?? 0) + 1]}</span>
          ) : (
            <span className="text-ui-2xs text-ink-subtle">Not training</span>
          )}
          <Meter className="w-full" value={pilot.morale / 100} label={`${pilot.name} morale`} status={pilot.morale < 40 ? 'pending' : 'done'} />
        </span>
      </RosterRowButton>
      {expanded && <PilotDetail pilot={pilot} state={state} />}
    </RosterRow>
  );
}

/** <summary>The pilot roster: one calm row per pilot showing status, ship, training and morale, opening to training, focus, skills and ship assignment.</summary> */
export function PilotsView({ expandedId, onToggle }: { expandedId: string | null; onToggle: (id: string) => void }) {
  const state = useGameStore(s => s.state);
  const pilots = Object.values(state.systems.fleet.pilots);
  const training = pilots.filter(pilot => pilot.skills.activeSkillId).length;
  const idle = pilots.filter(pilot => !pilot.assignedShipId).length;
  return (
    <div className="flex flex-col gap-2 p-4">
      <p className="px-0.5 font-ui text-ui-xs text-ink-muted">
        <span className="font-num">{training}</span> training · <span className="font-num">{idle}</span> without a ship
      </p>
      {pilots.length === 0 && <p className="rounded-xl border border-dashed border-surface-600 p-4 font-ui text-ui-sm text-ink-muted">No pilots yet. Hire one from the Hangar tab.</p>}
      {pilots.map(pilot => (
        <PilotRow key={pilot.id} pilot={pilot} state={state} expanded={expandedId === pilot.id} onToggle={() => onToggle(pilot.id)} />
      ))}
    </div>
  );
}
