import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { isScenePanel, useUiStore, type InspectorTarget } from '@/stores/uiStore';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { buildSectors, generateGalaxy, getSystemById } from '@/game/galaxy/galaxy.gen';
import { findRoute, getReachableSystems } from '@/game/galaxy/route.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import type { RouteSecurityFilter } from '@/types/faction.types';
import {
  DEFAULT_JUMP_RANGE_LY,
  buildActiveRouteFromPath,
  buildSystemLookup,
  type ActiveRoute,
  type GalaxyGridHandle,
  type HoverPreview,
  type MapFilters,
  type OverlayMode,
  type RouteDispatchFeedback,
} from '@/ui/scene/galaxy/galaxyMap.model';
import { GalaxyGridView } from '@/ui/scene/galaxy/GalaxyGridView';
import { FilterPanel, RoutePlanner, StarSystemHoverCard } from '@/ui/scene/galaxy/mapControls';
import { InspectorTargetView } from '@/ui/inspector/InspectorContent';
import { ActionButton, IconButton, Inspector, Panel, Segmented, Sheet, cx } from '@/ui/primitives';

const OVERLAY_OPTIONS: ReadonlyArray<{ value: OverlayMode; label: string }> = [
  { value: 'default', label: 'Map' },
  { value: 'resource', label: 'Ore' },
  { value: 'fleet', label: 'Fleets' },
  { value: 'faction', label: 'Factions' },
];

const INSPECTOR_TABS: ReadonlyArray<{ value: 'intel' | 'route'; label: string }> = [
  { value: 'intel', label: 'Intel' },
  { value: 'route', label: 'Route' },
];

const DEFAULT_FILTERS: MapFilters = {
  highsec: true,
  lowsec: true,
  nullsec: true,
  showLabels: true,
  onlyVisited: false,
  onlyWithBelts: false,
  hasNullOres: false,
};

const Z_STEP = 0.08;

function bestJumpRange(shipDefinitionIds: string[]): number {
  let bonus = 0;
  for (const id of shipDefinitionIds) {
    const hull = HULL_DEFINITIONS[id];
    if (hull && hull.warpSpeedBonus > bonus) bonus = hull.warpSpeedBonus;
  }
  return Math.round(DEFAULT_JUMP_RANGE_LY + bonus * 100);
}

function targetSystemId(target: InspectorTarget | null, fleetLocations: Record<string, string>): string | null {
  if (!target) return null;
  if (target.kind === 'system') return target.id;
  if (target.kind === 'fleet') return fleetLocations[target.id] ?? target.systemId;
  return target.systemId;
}

export function GalaxyScene() {
  const seed = useGameStore(s => s.state.galaxy.seed);
  const currentSystemId = useGameStore(s => s.state.galaxy.currentSystemId);
  const visitedSystems = useGameStore(s => s.state.galaxy.visitedSystems);
  const initialZ = useGameStore(s => s.state.galaxy.galacticSliceZ ?? 0.5);
  const warp = useGameStore(s => s.state.galaxy.warp ?? null);
  const cancelWarp = useGameStore(s => s.cancelWarp);
  const issueFleetGroupOrder = useGameStore(s => s.issueFleetGroupOrder);
  const fleetShipsRecord = useGameStore(s => s.state.systems.fleet.ships);
  const fleetFleetsRecord = useGameStore(s => s.state.systems.fleet.fleets);

  const inspectorTarget = useUiStore(s => s.inspectorTarget);
  const inspect = useUiStore(s => s.inspect);
  const dockOpen = useUiStore(s => !isScenePanel(s.activePanel));
  const savedPanelState = useUiStore(s => s.panelStates.starmap);
  const setPanelState = useUiStore(s => s.setPanelState);
  const viewport = useResponsiveViewport();
  const compact = viewport.isPhone;
  const hoverEnabled = !viewport.isCoarsePointer && !compact;

  const allSystems = useMemo(() => generateGalaxy(seed), [seed]);
  const systemById = useMemo(() => buildSystemLookup(allSystems), [allSystems]);
  const sectors = useMemo(() => buildSectors(allSystems), [allSystems]);
  const fleetShips = useMemo(() => Object.values(fleetShipsRecord), [fleetShipsRecord]);
  const playerFleets = useMemo(() => Object.values(fleetFleetsRecord), [fleetFleetsRecord]);
  const fleetLocations = useMemo(
    () => Object.fromEntries(playerFleets.map(fleet => [fleet.id, fleet.currentSystemId])),
    [playerFleets],
  );
  const fleetJumpRangeLY = useMemo(() => bestJumpRange(fleetShips.map(ship => ship.shipDefinitionId)), [fleetShips]);
  const currentSystem = useMemo(() => getSystemById(seed, currentSystemId), [seed, currentSystemId]);

  const [zSlice, setZSlice] = useState(initialZ);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState<MapFilters>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overlay, setOverlay] = useState<OverlayMode>('default');
  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null);
  const [tab, setTab] = useState<'intel' | 'route'>(() => savedPanelState.rightTab ?? 'intel');
  const [routeOpen, setRouteOpen] = useState(() => savedPanelState.rightTab === 'route');
  const [routeFrom, setRouteFrom] = useState<string | null>(() => savedPanelState.routeFrom ?? currentSystemId);
  const [routeTo, setRouteTo] = useState<string | null>(() => savedPanelState.routeTo ?? null);
  const [routeFilter, setRouteFilter] = useState<RouteSecurityFilter>(() => savedPanelState.routeFilter ?? 'shortest');
  const [routeFleetId, setRouteFleetId] = useState<string | null>(() => savedPanelState.routeFleetId ?? null);
  const [jumpRangeLY, setJumpRangeLY] = useState(DEFAULT_JUMP_RANGE_LY);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [routeComputed, setRouteComputed] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<RouteDispatchFeedback | null>(null);
  const gridRef = useRef<GalaxyGridHandle>(null);
  const mapSelectionRef = useRef(false);
  const focusedSystemRef = useRef<string | null>(null);

  const selectedId = targetSystemId(inspectorTarget, fleetLocations);
  const inspectorOpen = !dockOpen && (inspectorTarget !== null || routeOpen);
  const activeTab = inspectorTarget ? tab : 'route';

  useEffect(() => {
    setPanelState('starmap', { selectedId, rightTab: tab, routeFrom, routeTo, routeFilter, routeFleetId });
  }, [selectedId, tab, routeFrom, routeTo, routeFilter, routeFleetId, setPanelState]);

  useEffect(() => {
    if (!selectedId) {
      focusedSystemRef.current = null;
      return;
    }
    if (focusedSystemRef.current === selectedId) return;
    focusedSystemRef.current = selectedId;
    if (mapSelectionRef.current) {
      mapSelectionRef.current = false;
      return;
    }
    gridRef.current?.focusSystem(selectedId);
  }, [selectedId]);

  useEffect(() => {
    if (!hoverEnabled) setHoverPreview(null);
  }, [hoverEnabled]);

  const warpFromSystem = useMemo(() => (warp ? systemById.get(warp.fromSystemId) ?? null : null), [systemById, warp]);
  const warpToSystem = useMemo(() => (warp ? systemById.get(warp.toSystemId) ?? null : null), [systemById, warp]);
  const reachable = useMemo(
    () => getReachableSystems(allSystems, currentSystemId, jumpRangeLY),
    [allSystems, currentSystemId, jumpRangeLY],
  );

  const resetRoute = useCallback(() => {
    setActiveRoute(null);
    setRouteComputed(false);
    setDispatchFeedback(null);
  }, []);

  const handleSystemClick = useCallback((id: string) => {
    if (activeTab === 'route' && inspectorOpen) {
      setRouteTo(id);
      resetRoute();
      mapSelectionRef.current = true;
      inspect({ kind: 'system', id, systemId: id });
      return;
    }
    if (inspectorTarget?.kind === 'system' && inspectorTarget.id === id) {
      inspect(null);
      return;
    }
    mapSelectionRef.current = true;
    setTab('intel');
    inspect({ kind: 'system', id, systemId: id });
  }, [activeTab, inspect, inspectorOpen, inspectorTarget, resetRoute]);

  const handleRouteTo = useCallback((systemId: string) => {
    setRouteTo(systemId);
    resetRoute();
    setTab('route');
  }, [resetRoute]);

  const handleComputeRoute = useCallback(() => {
    setDispatchFeedback(null);
    if (!routeFrom || !routeTo) return;
    const result = findRoute(allSystems, routeFrom, routeTo, jumpRangeLY, routeFilter);
    setActiveRoute(result ? buildActiveRouteFromPath(systemById, result.path) : null);
    setRouteComputed(true);
  }, [allSystems, jumpRangeLY, routeFilter, routeFrom, routeTo, systemById]);

  const handleDispatch = useCallback((fleetId: string) => {
    if (!routeTo) {
      setDispatchFeedback({ tone: 'error', text: 'Pick a destination before dispatching a fleet.' });
      return false;
    }
    const dispatched = issueFleetGroupOrder(fleetId, routeTo, routeFilter);
    setDispatchFeedback(dispatched
      ? { tone: 'success', text: 'Order issued. The fleet will depart on the next travel tick.' }
      : { tone: 'error', text: 'Dispatch failed. Recompute the route with the fleet\'s range or confirm the fleet is ready to move.' });
    return dispatched;
  }, [issueFleetGroupOrder, routeFilter, routeTo]);

  useEffect(() => {
    if (!routeFleetId) return;
    const fleet = fleetFleetsRecord[routeFleetId];
    if (!fleet) {
      setRouteFleetId(null);
      return;
    }
    setRouteFrom(fleet.currentSystemId);
    const shipIds = new Set(fleet.shipIds);
    setJumpRangeLY(bestJumpRange(fleetShips.filter(ship => shipIds.has(ship.id)).map(ship => ship.shipDefinitionId)));
    setActiveRoute(null);
    setRouteComputed(false);
    setDispatchFeedback(null);
  }, [routeFleetId]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeInspector = useCallback(() => {
    inspect(null);
    setRouteOpen(false);
  }, [inspect]);

  const routePlanner = (
    <div className="p-3">
      <RoutePlanner
        allSystems={allSystems}
        visitedSystems={visitedSystems}
        currentSystemId={currentSystemId}
        routeFrom={routeFrom}
        routeTo={routeTo}
        jumpRangeLY={jumpRangeLY}
        routeFilter={routeFilter}
        activeRoute={activeRoute}
        routeComputed={routeComputed}
        onSetFrom={id => { setRouteFrom(id); resetRoute(); }}
        onSetTo={id => { setRouteTo(id); resetRoute(); }}
        onSetJumpRange={ly => { setDispatchFeedback(null); setJumpRangeLY(ly); }}
        onSetFilter={filter => { setRouteFilter(filter); resetRoute(); }}
        onComputeRoute={handleComputeRoute}
        onClearRoute={resetRoute}
        fleetJumpRangeLY={fleetJumpRangeLY}
        playerFleets={playerFleets}
        fleetShips={fleetShips}
        routeFleetId={routeFleetId}
        onSetFleet={id => { setDispatchFeedback(null); setRouteFleetId(id); }}
        onDispatch={handleDispatch}
        dispatchFeedback={dispatchFeedback}
      />
    </div>
  );

  const tabs = inspectorTarget ? (
    <Segmented mode="tabs" label="Inspector view" options={INSPECTOR_TABS} value={activeTab} onChange={setTab} />
  ) : null;

  const inspectorContent = inspectorTarget ? (
    <InspectorTargetView target={inspectorTarget} onRouteTo={handleRouteTo}>
      {view => (
        <Inspector
          eyebrow={view.eyebrow}
          title={view.title}
          status={<div className="flex flex-col gap-2">{view.status}{tabs}</div>}
          onClose={closeInspector}
          footer={activeTab === 'intel' ? view.footer : null}
          className={cx('h-full', compact && 'rounded-b-none border-x-0 border-b-0')}
        >
          {activeTab === 'intel' ? view.body : routePlanner}
        </Inspector>
      )}
    </InspectorTargetView>
  ) : (
    <Inspector eyebrow="Navigation" title="Route planner" onClose={closeInspector} className={cx('h-full', compact && 'rounded-b-none border-x-0 border-b-0')}>
      {routePlanner}
    </Inspector>
  );

  const hoveredSystem = hoverPreview ? systemById.get(hoverPreview.systemId) ?? null : null;

  return (
    <div className="absolute inset-0">
      <GalaxyGridView
        ref={gridRef}
        allSystems={allSystems}
        systemById={systemById}
        sectors={sectors}
        currentSystemId={currentSystemId}
        visitedSystems={visitedSystems}
        zSlice={zSlice}
        filters={filters}
        searchQuery={searchQuery}
        onSystemClick={handleSystemClick}
        selectedId={selectedId}
        reachable={reachable}
        jumpRangeLY={jumpRangeLY}
        overlay={overlay}
        fleetShips={fleetShips}
        playerFleets={playerFleets}
        activeRoute={activeRoute}
        warpState={warp}
        warpFromSystem={warpFromSystem}
        warpToSystem={warpToSystem}
        onHoverChange={hoverEnabled ? setHoverPreview : undefined}
      />

      {hoverEnabled && hoverPreview && hoveredSystem && (
        <StarSystemHoverCard
          hover={hoverPreview}
          sys={hoveredSystem}
          currentSystem={currentSystem}
          visitedSystems={visitedSystems}
          activeRoute={activeRoute}
          fleetShips={fleetShips}
          playerFleets={playerFleets}
        />
      )}

      <Panel
        as="div"
        aria-label="Map controls"
        className={cx(
          'absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2 p-2',
          inspectorOpen && !compact ? 'max-w-[calc(100%-min(24rem,45%)-2.25rem)]' : 'max-w-[calc(100%-1.5rem)]',
        )}
      >
        <input
          type="search"
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
          placeholder="Search systems"
          aria-label="Search systems"
          className="h-9 min-w-0 flex-1 rounded-lg sm:w-44 sm:flex-none border border-surface-600 bg-surface-900 px-3 font-ui text-ui-sm text-ink placeholder:text-ink-subtle focus:border-cyan-400/60 focus:outline-none"
        />
        {!compact && <Segmented label="Map overlay" options={OVERLAY_OPTIONS} value={overlay} onChange={setOverlay} />}
        <ActionButton size="sm" aria-pressed={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
          Filters
        </ActionButton>
        <ActionButton
          size="sm"
          tone={inspectorOpen && activeTab === 'route' ? 'primary' : 'secondary'}
          aria-pressed={inspectorOpen && activeTab === 'route'}
          onClick={() => {
            if (inspectorOpen && activeTab === 'route') {
              setTab('intel');
              setRouteOpen(false);
              return;
            }
            setTab('route');
            setRouteOpen(true);
          }}
        >
          Route
        </ActionButton>
        {warp && warpToSystem && (
          <ActionButton size="sm" tone="danger" onClick={cancelWarp}>
            Abort warp to {warpToSystem.name}
          </ActionButton>
        )}
      </Panel>

      <div className={cx(compact && inspectorOpen && 'hidden', 'absolute top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1', inspectorOpen && !compact ? 'right-[calc(min(24rem,45%)+1.5rem)]' : 'right-3')}>
        <span className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">Z</span>
        <IconButton label="Raise depth slice" onClick={() => setZSlice(z => Math.min(0.96, z + Z_STEP))}>▲</IconButton>
        <IconButton label="Reset to galactic plane" onClick={() => setZSlice(0.5)}>●</IconButton>
        <IconButton label="Lower depth slice" onClick={() => setZSlice(z => Math.max(0.04, z - Z_STEP))}>▼</IconButton>
        <span className="font-num text-ui-2xs text-ink-subtle">{Math.round(zSlice * 100)}</span>
      </div>

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Map filters" side={compact ? 'bottom' : 'left'}>
        {compact && (
          <div className="px-4 pt-3">
            <Segmented label="Map overlay" options={OVERLAY_OPTIONS} value={overlay} onChange={setOverlay} />
          </div>
        )}
        <FilterPanel filters={filters} onChange={setFilters} layout="sheet" />
      </Sheet>

      {inspectorOpen && (
        <div
          className={cx(
            'absolute z-30',
            compact ? 'inset-x-0 bottom-0 h-[65%]' : 'bottom-3 right-3 top-3 w-[min(24rem,45%)]',
          )}
        >
          {inspectorContent}
        </div>
      )}
    </div>
  );
}
