import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { FleetsHeader } from '@/ui/features/fleets/FleetsHeader';
import { FleetList } from '@/ui/features/fleets/FleetList';
import { FleetDetail } from '@/ui/features/fleets/FleetDetail';
import { OperationsTabHost, PilotsTab, ShipsTab } from '@/ui/features/fleets/LegacyTabs';
import { useFleetsData, type FleetsTabId } from '@/ui/features/fleets/fleetsView';
import { ActionButton, Segmented } from '@/ui/primitives';

const TAB_IDS: ReadonlyArray<FleetsTabId> = ['fleets', 'pilots', 'ships', 'operations'];

function isFleetsTab(value: string | undefined): value is FleetsTabId {
  return !!value && (TAB_IDS as ReadonlyArray<string>).includes(value);
}

/** <summary>The Fleets dock panel: corp fleet stats, a fleet list with a detail view, and the pilots, ships and operations tabs.</summary> */
export function FleetsPanel() {
  const savedPanelState = useUiStore(s => s.panelStates.fleet);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const inspect = useUiStore(s => s.inspect);
  const viewport = useResponsiveViewport();
  const phone = viewport.isPhone;

  const [tab, setTab] = useState<FleetsTabId>(() => savedPanelState.activeTab ?? 'fleets');
  const [selectedFleetId, setSelectedFleetId] = useState<string | null>(() => savedPanelState.expandedId ?? null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedWingId, setSelectedWingId] = useState<string | null>(() => savedPanelState.selectedWingId ?? null);
  const [focusWingId, setFocusWingId] = useState<string | null>(null);
  const [openOrders, setOpenOrders] = useState(false);
  const [phoneDetail, setPhoneDetail] = useState(false);

  const { summaries, overview, activityById } = useFleetsData();
  const [pilotCount, shipCount] = useGameStore(useShallow(s => [
    Object.keys(s.state.systems.fleet.pilots).length,
    Object.keys(s.state.systems.fleet.ships).length,
  ]));

  const selected = summaries.find(summary => summary.id === selectedFleetId) ?? summaries[0] ?? null;
  const strongestName = summaries.find(summary => summary.id === overview.strongestFleetId)?.name ?? null;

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
      setOpenOrders(true);
      setPhoneDetail(true);
    } else if (focusTarget.entityType === 'fleet') {
      setTab(section === 'operations' ? 'operations' : 'fleets');
      setSelectedFleetId(focusTarget.entityId);
      setFocusWingId(null);
      setPhoneDetail(true);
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
      setOpenOrders(false);
    }
    setSelectedFleetId(fleetId);
    setPhoneDetail(true);
  };

  const toggleExpanded = (id: string) => setExpandedId(previous => (previous === id ? null : id));

  const tabOptions = [
    { value: 'fleets' as const, label: `Fleets ${summaries.length}` },
    { value: 'ships' as const, label: `Ships ${shipCount}` },
    { value: 'pilots' as const, label: `Pilots ${pilotCount}` },
    { value: 'operations' as const, label: 'Operations' },
  ];

  const detail = selected ? (
    <FleetDetail
      key={`${selected.id}:${openOrders ? 'orders' : 'overview'}`}
      summary={selected}
      activity={activityById[selected.id] ?? ''}
      selectedWingId={selectedWingId}
      focusWingId={focusWingId}
      onSelectedWingChange={setSelectedWingId}
      initialTab={openOrders ? 'orders' : 'overview'}
    />
  ) : (
    <div className="flex items-center justify-center p-8 font-ui text-ui-sm text-ink-muted">Form a fleet to see its details here.</div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <FleetsHeader overview={overview} strongestName={strongestName} />
      <div className="shrink-0 border-b border-surface-600/40 px-4 pt-2">
        <Segmented mode="tabs" label="Fleets views" options={tabOptions} value={tab} onChange={setTab} />
      </div>

      {tab === 'fleets' && (
        phone ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {phoneDetail && selected ? (
              <>
                <div className="shrink-0 px-4 pt-2">
                  <ActionButton size="sm" tone="ghost" onClick={() => setPhoneDetail(false)}>← All fleets</ActionButton>
                </div>
                {detail}
              </>
            ) : (
              <FleetList summaries={summaries} activityById={activityById} selectedId={selectedId} onSelect={selectFleet} />
            )}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[272px_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col border-r border-surface-600/40">
              <FleetList summaries={summaries} activityById={activityById} selectedId={selectedId} onSelect={selectFleet} />
            </div>
            {detail}
          </div>
        )
      )}

      {tab !== 'fleets' && (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {tab === 'pilots' && <PilotsTab expandedId={expandedId} onToggle={toggleExpanded} />}
          {tab === 'ships' && <ShipsTab expandedId={expandedId} onToggle={toggleExpanded} />}
          {tab === 'operations' && <OperationsTabHost />}
        </div>
      )}
    </div>
  );
}
