import { useMemo } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { OperationsTab, PilotCard, ShipCard } from '@/ui/features/fleets/legacy/FleetLegacy';

interface ExpandableTabProps {
  expandedId: string | null;
  onToggle: (id: string) => void;
}

function EmptyState({ children }: { children: string }) {
  return <p className="rounded-xl border border-dashed border-surface-600 p-4 font-ui text-ui-sm text-ink-muted">{children}</p>;
}

/** <summary>Pilot roster, using the existing pilot cards until they are rebuilt.</summary> */
export function PilotsTab({ expandedId, onToggle }: ExpandableTabProps) {
  const state = useGameStore(s => s.state);
  const pilots = Object.values(state.systems.fleet.pilots);
  return (
    <div className="flex flex-col gap-2 p-4">
      {pilots.length === 0 && <EmptyState>No pilots in the roster.</EmptyState>}
      {pilots.map(pilot => (
        <PilotCard key={pilot.id} pilot={pilot} state={state} expanded={expandedId === pilot.id} onToggle={() => onToggle(pilot.id)} />
      ))}
    </div>
  );
}

/** <summary>Ship list, using the existing ship cards until they are rebuilt.</summary> */
export function ShipsTab({ expandedId, onToggle }: ExpandableTabProps) {
  const state = useGameStore(s => s.state);
  const galaxy = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const systemNameById = useMemo(() => Object.fromEntries(galaxy.map(system => [system.id, system.name])), [galaxy]);
  const ships = Object.values(state.systems.fleet.ships);
  return (
    <div className="flex flex-col gap-2 p-4">
      {ships.length === 0 && <EmptyState>No ships deployed. Manufacture a hull and deploy it from Operations.</EmptyState>}
      {ships.map(ship => (
        <ShipCard key={ship.id} ship={ship} state={state} systemNameById={systemNameById} expanded={expandedId === ship.id} onToggle={() => onToggle(ship.id)} />
      ))}
    </div>
  );
}

/** <summary>Fleet operations view, using the existing operations content until it is rebuilt.</summary> */
export function OperationsTabHost() {
  const state = useGameStore(s => s.state);
  return (
    <div className="flex flex-col gap-2 p-4">
      <OperationsTab state={state} />
    </div>
  );
}
