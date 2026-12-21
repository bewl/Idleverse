import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { FleetOrdersView } from '@/ui/features/fleets/setup/FleetOrdersView';
import { FleetWingsView } from '@/ui/features/fleets/setup/FleetWingsView';
import { FleetCommandView } from '@/ui/features/fleets/setup/FleetCommandView';
import { ActionButton, Segmented } from '@/ui/primitives';

export type FleetSetupTab = 'orders' | 'wings' | 'command';

interface FleetSetupProps {
  fleetId: string;
  tab: FleetSetupTab;
  onTabChange: (tab: FleetSetupTab) => void;
  onBack: () => void;
  focusWingId: string | null;
  selectedWingId: string | null;
  onSelectedWingChange: (wingId: string | null) => void;
}

function FleetTitle({ fleetId, name }: { fleetId: string; name: string }) {
  const renameFleet = useGameStore(s => s.renamePlayerFleet);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const save = () => {
    const next = draft.trim();
    if (next && next !== name) renameFleet(fleetId, next);
    setEditing(false);
  };
  if (editing) {
    return (
      <input
        autoFocus
        aria-label="Fleet name"
        value={draft}
        maxLength={32}
        onChange={event => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={event => {
          if (event.key === 'Enter') save();
          if (event.key === 'Escape') setEditing(false);
        }}
        className="min-w-0 flex-1 rounded-md border border-surface-600 bg-surface-950 px-2 py-1 font-ui text-ui-base font-semibold text-ink-strong focus:border-cyan-400 focus:outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      title="Rename fleet"
      onClick={() => { setDraft(name); setEditing(true); }}
      className="min-w-0 flex-1 truncate text-left font-ui text-ui-base font-semibold text-ink-strong hover:text-cyan-200"
    >
      {name}
    </button>
  );
}

/** <summary>One fleet's setup, opened from the Command list: orders, wings and command in three tabs.</summary> */
export function FleetSetup({ fleetId, tab, onTabChange, onBack, focusWingId, selectedWingId, onSelectedWingChange }: FleetSetupProps) {
  const name = useGameStore(s => s.state.systems.fleet.fleets[fleetId]?.name ?? null);
  const wingCount = useGameStore(s => s.state.systems.fleet.fleets[fleetId]?.wings.length ?? 0);
  if (name === null) return null;
  const tabs = [
    { value: 'orders' as const, label: 'Orders' },
    { value: 'wings' as const, label: `Wings ${wingCount}` },
    { value: 'command' as const, label: 'Command' },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3">
        <ActionButton size="sm" tone="ghost" onClick={onBack}>← All fleets</ActionButton>
        <FleetTitle key={name} fleetId={fleetId} name={name} />
      </div>
      <div className="shrink-0 px-4 pt-2">
        <Segmented label={`${name} setup`} options={tabs} value={tab} onChange={onTabChange} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-4">
        {tab === 'orders' && <FleetOrdersView fleetId={fleetId} />}
        {tab === 'wings' && <FleetWingsView fleetId={fleetId} focusWingId={focusWingId} selectedWingId={selectedWingId} onSelectedWingChange={onSelectedWingChange} />}
        {tab === 'command' && <FleetCommandView fleetId={fleetId} onDisbanded={onBack} />}
      </div>
    </div>
  );
}
