import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { FleetsHeader } from '@/ui/features/fleets/FleetsHeader';
import { CommandFleetList } from '@/ui/features/fleets/CommandFleetList';
import { FleetSetup, type FleetSetupTab } from '@/ui/features/fleets/setup/FleetSetup';
import { PilotsView } from '@/ui/features/fleets/PilotsView';
import { ShipsView } from '@/ui/features/fleets/ShipsView';
import { HangarView } from '@/ui/features/fleets/HangarView';
import { useFleetsData, type FleetsTabId } from '@/ui/features/fleets/fleetsView';
import { Segmented } from '@/ui/primitives';

const TAB_IDS: ReadonlyArray<FleetsTabId> = ['fleets', 'pilots', 'ships', 'operations'];

interface SetupView {
  fleetId: string;
  tab: FleetSetupTab;
}

function isFleetsTab(value: string | undefined): value is FleetsTabId {
  return !!value && (TAB_IDS as ReadonlyArray<string>).includes(value);
}

/** <summary>The Command dock panel: fleets as a calm list with one expanded card, a setup view per fleet, and the ships, pilots and hangar tabs.</summary> */
export function FleetsPanel() {
  const savedPanelState = useUiStore(s => s.panelStates.fleet);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const inspect = useUiStore(s => s.inspect);

  const [tab, setTab] = useState<FleetsTabId>(() => savedPanelState.activeTab ?? 'fleets');
  const [selectedFleetId, setSelectedFleetId] = useState<string | null>(() => savedPanelState.expandedId ?? null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedWingId, setSelectedWingId] = useState<string | null>(() => savedPanelState.selectedWingId ?? null);
  const [focusWingId, setFocusWingId] = useState<string | null>(null);
  const [setup, setSetup] = useState<SetupView | null>(null);

  const { summaries, overview, activityById } = useFleetsData();
  const [pilotCount, shipCount] = useGameStore(useShallow(s => [
    Object.keys(s.state.systems.fleet.pilots).length,
    Object.keys(s.state.systems.fleet.ships).length,
  ]));

  const selected = summaries.find(summary => summary.id === selectedFleetId) ?? summaries[0] ?? null;
  const setupSummary = setup ? summaries.find(summary => summary.id === setup.fleetId) ?? null : null;

  useEffect(() => {
    if (!focusTarget) return;
    const section = focusTarget.panelSection;
    if (focusTarget.entityType === 'wing') {
      const fleets = useGameStore.getState().state.systems.fleet.fleets;
      const ownerId = focusTarget.parentEntityId
        ?? Object.values(fleets).find(fleet => (fleet.wings ?? []).some(wing => wing.id === focusTarget.entityId))?.id
        ?? null;
      if (!ownerId) return;
      setTab('fleets');
      setSelectedFleetId(ownerId);
      setSelectedWingId(focusTarget.entityId);
      setFocusWingId(focusTarget.entityId);
      setSetup({ fleetId: ownerId, tab: 'wings' });
    } else if (focusTarget.entityType === 'fleet') {
      setTab(section === 'operations' ? 'operations' : 'fleets');
      setSelectedFleetId(focusTarget.entityId);
      setFocusWingId(null);
      setSetup(null);
    } else if (focusTarget.entityType === 'pilot') {
      setTab('pilots');
      setExpandedId(focusTarget.entityId);
    } else if (focusTarget.entityType === 'ship') {
      setTab('ships');
      setExpandedId(focusTarget.entityId);
    } else if (focusTarget.entityType === 'panel') {
      if (!isFleetsTab(section)) return;
      setTab(section);
    } else {
      return;
    }
    clearFocus();
  }, [focusTarget, clearFocus]);

  useEffect(() => {
    setPanelState('fleet', { activeTab: tab, expandedId: selected?.id ?? null, selectedWingId });
  }, [tab, selected?.id, selectedWingId, setPanelState]);

  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (tab === 'fleets' && selectedId) inspect({ kind: 'fleet', id: selectedId, systemId: null });
  }, [tab, selectedId, inspect]);

  const selectFleet = (fleetId: string) => {
    if (fleetId !== selectedId) {
      setSelectedWingId(null);
      setFocusWingId(null);
    }
    setSelectedFleetId(fleetId);
  };

  const openSetup = (fleetId: string, setupTab: FleetSetupTab) => {
    selectFleet(fleetId);
    setSetup({ fleetId, tab: setupTab });
  };

  const changeTab = (next: FleetsTabId) => {
    setTab(next);
    setSetup(null);
  };

  const toggleExpanded = (id: string) => setExpandedId(previous => (previous === id ? null : id));

  const tabOptions = [
    { value: 'fleets' as const, label: `Fleets ${summaries.length}` },
    { value: 'ships' as const, label: `Ships ${shipCount}` },
    { value: 'pilots' as const, label: `Pilots ${pilotCount}` },
    { value: 'operations' as const, label: 'Hangar' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FleetsHeader overview={overview} />
      <div className="shrink-0 border-b border-surface-600/40 px-4">
        <Segmented mode="tabs" label="Command views" options={tabOptions} value={tab} onChange={changeTab} />
      </div>

      {tab === 'fleets' && (
        setupSummary && setup ? (
          <FleetSetup
            fleetId={setupSummary.id}
            tab={setup.tab}
            onTabChange={next => setSetup({ fleetId: setupSummary.id, tab: next })}
            onBack={() => setSetup(null)}
            focusWingId={focusWingId}
            selectedWingId={selectedWingId}
            onSelectedWingChange={setSelectedWingId}
          />
        ) : (
          <CommandFleetList
            summaries={summaries}
            activityById={activityById}
            selectedId={selectedId}
            onSelect={selectFleet}
            onOpenSetup={openSetup}
          />
        )
      )}

      {tab !== 'fleets' && (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {tab === 'pilots' && <PilotsView expandedId={expandedId} onToggle={toggleExpanded} />}
          {tab === 'ships' && <ShipsView expandedId={expandedId} onToggle={toggleExpanded} />}
          {tab === 'operations' && <HangarView />}
        </div>
      )}
    </div>
  );
}
