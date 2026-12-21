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
  sysToWorld,
  type ActiveRoute,
  type GalaxyGridHandle,
  type HoverPreview,
  type MapFilters,
  type RouteDispatchFeedback,
  STAR_COL,
} from '@/ui/scene/galaxy/galaxyMap.model';
import { GLOW_PEAK, GLOW_PEAK_SCALE, ZoomThroughHint, starGlowStyle } from '@/ui/scene/zoomTransition';
import { GalaxyGridView, type LeadMarker } from '@/ui/scene/galaxy/GalaxyGridView';
import { LeadsPanel } from '@/ui/scene/galaxy/LeadsPanel';
import { useLeads } from '@/ui/scene/galaxy/useLeads';
import type { Lead } from '@/game/selectors/leads';
import { selectSystemOperations } from '@/game/selectors/operations';
import { selectSystemActions, type SystemAction } from '@/game/selectors/systemActions';
import { SystemActionMenu } from '@/ui/scene/galaxy/SystemActionMenu';
import { useMapOrders, type MapOrderOutcome } from '@/ui/scene/galaxy/useMapOrders';
import { FilterPanel, RoutePlanner, StarSystemHoverCard } from '@/ui/scene/galaxy/mapControls';
import { InspectorTargetView } from '@/ui/inspector/InspectorContent';
import { opportunityKey, tradeGoodIds, tradeLanes, type TradeOpportunity } from '@/game/selectors/trade';
import { evaluateLens, type MapLens } from '@/game/selectors/mapLens';
import { STARTER_VIEW_ID, builtInViews, loadCurrentLens, loadSavedViews, overlayForLens, paintLens, sameLens, storeCurrentLens, storeSavedViews, type LensView } from '@/ui/scene/galaxy/lensView';
import { LensPanel, type LensOriginOption } from '@/ui/scene/galaxy/LensPanel';
import { TradeFromHere } from '@/ui/scene/galaxy/TradeFromHere';
import { ActionButton, IconButton, Inspector, Panel, Segmented, Sheet, cx } from '@/ui/primitives';

type InspectorTab = 'intel' | 'route' | 'trade';

const INSPECTOR_TABS: ReadonlyArray<{ value: InspectorTab; label: string }> = [
  { value: 'intel', label: 'Intel' },
  { value: 'trade', label: 'Trade' },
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
  showOperations: true,
  onlyOperations: false,
};

const Z_STEP = 0.08;
const LEAD_FOCUS_MIN_DISTANCE = 110;
const LEAD_FOCUS_MAX_DISTANCE = 280;
const LEAD_FOCUS_SPAN_FACTOR = 2.4;
const MENU_TOAST_MS = 3500;
const DIVE_MS = 900;
const EMERGE_MS = 900;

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
  const tradeRoutes = useGameStore(s => s.state.systems.fleet.tradeRoutes);
  const marketStock = useGameStore(s => s.state.galaxy.marketStock);
  const marketClock = useGameStore(s => Math.floor(s.state.lastUpdatedAt / 60_000));
  const marketPrices = useGameStore(s => s.state.systems.market.prices);
  const npcState = useGameStore(s => s.state.galaxy.npcGroupStates);
  const hqSystemId = useGameStore(s => s.state.systems.factions.homeStationSystemId);
  const manufacturingQueue = useGameStore(s => s.state.systems.manufacturing.queue);
  const reprocessingQueue = useGameStore(s => s.state.systems.reprocessing.queue);
  const outposts = useGameStore(s => s.state.systems.factions.outposts);

  const inspectorTarget = useUiStore(s => s.inspectorTarget);
  const inspect = useUiStore(s => s.inspect);
  const navigate = useUiStore(s => s.navigate);
  const enterSystem = useUiStore(s => s.enterSystem);
  const systemZoom = useUiStore(s => s.systemZoom);
  const setSystemZoom = useUiStore(s => s.setSystemZoom);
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
  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null);
  const [tab, setTab] = useState<InspectorTab>(() => savedPanelState.rightTab ?? 'intel');
  const tradeGoods = useMemo(() => tradeGoodIds(marketPrices), [marketPrices]);
  const [storedLens, setStoredLens] = useState<MapLens>(() => loadCurrentLens() ?? { colorBy: null, good: '', filters: [] });
  const lens = useMemo<MapLens>(
    () => (tradeGoods.includes(storedLens.good) || tradeGoods.length === 0 ? storedLens : { ...storedLens, good: tradeGoods[0] }),
    [storedLens, tradeGoods],
  );
  const [previewLens, setPreviewLens] = useState<MapLens | null>(null);
  const shownLens = previewLens ?? lens;
  const overlay = overlayForLens(shownLens);
  const [lensOpen, setLensOpen] = useState(() => lens.colorBy !== null || lens.filters.length > 0);
  const [savedViews, setSavedViews] = useState<LensView[]>(loadSavedViews);
  const [lensOriginId, setLensOriginId] = useState<string | null>(null);
  const [tradePreviewKey, setTradePreviewKey] = useState<string | null>(null);
  const { leads, dismiss: dismissLead, confirm: confirmLead, refresh: refreshLeads } = useLeads(allSystems);
  const runOrder = useMapOrders();
  const [menu, setMenu] = useState<{ systemId: string; x: number; y: number; version: number } | null>(null);
  const [menuPreview, setMenuPreview] = useState<SystemAction | null>(null);
  const [menuToast, setMenuToast] = useState<(MapOrderOutcome & { x: number; y: number }) | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const selectedLead = leads.find(lead => lead.id === leadId) ?? null;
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
  const glowRef = useRef<HTMLDivElement>(null);
  const zoomHandledRef = useRef<string | null>(null);
  const [zoomPush, setZoomPush] = useState(0);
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

  useEffect(() => {
    if (!systemZoom) {
      zoomHandledRef.current = null;
      return;
    }
    const key = `${systemZoom.systemId}|${systemZoom.phase}`;
    if (zoomHandledRef.current === key) return;
    const { systemId, phase } = systemZoom;
    const glow = glowRef.current;
    if (phase === 'diving') {
      zoomHandledRef.current = key;
      setZoomPush(0);
      setHoverPreview(null);
      const target = systemById.get(systemId);
      if (glow && target) {
        Object.assign(glow.style, starGlowStyle(STAR_COL[target.starType] ?? '#fff4e8', target.starColor));
        glow.animate(
          [
            { opacity: 0, transform: 'scale(0.15)' },
            { opacity: 0, transform: 'scale(0.15)', offset: 0.4 },
            { opacity: GLOW_PEAK, transform: `scale(${GLOW_PEAK_SCALE})` },
          ],
          { duration: DIVE_MS, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'forwards' },
        );
      }
      gridRef.current?.diveInto(systemId, DIVE_MS, () => {
        navigate('system', { entityType: 'system', entityId: systemId });
        setSystemZoom({ systemId, phase: 'arriving' });
      });
      return;
    }
    if (phase === 'emerging') {
      zoomHandledRef.current = key;
      const target = systemById.get(systemId);
      if (glow && target) {
        Object.assign(glow.style, starGlowStyle(STAR_COL[target.starType] ?? '#fff4e8', target.starColor));
        glow.animate(
          [
            { opacity: GLOW_PEAK, transform: `scale(${GLOW_PEAK_SCALE})` },
            { opacity: 0, transform: 'scale(0.2)' },
          ],
          { duration: EMERGE_MS * 0.5, easing: 'cubic-bezier(.1,.6,.3,1)', fill: 'forwards' },
        );
      }
      gridRef.current?.emergeFrom(systemId, EMERGE_MS);
      window.setTimeout(() => setSystemZoom(null), EMERGE_MS);
    }
  }, [navigate, setSystemZoom, systemById, systemZoom]);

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
    if (activeTab === 'trade' && inspectorOpen) {
      setTradePreviewKey(null);
      setActiveRoute(null);
    } else {
      setTab('intel');
    }
    inspect({ kind: 'system', id, systemId: id });
  }, [activeTab, inspect, inspectorOpen, inspectorTarget, resetRoute]);

  const lensOrigin = lensOriginId && systemById.has(lensOriginId) ? lensOriginId : currentSystemId;
  const evaluateOnMap = useCallback((target: MapLens) => {
    const live = useGameStore.getState().state;
    return evaluateLens({
      ...live,
      lastUpdatedAt: marketClock * 60_000,
      galaxy: { ...live.galaxy, marketStock, visitedSystems, npcGroupStates: npcState },
      systems: { ...live.systems, market: { ...live.systems.market, prices: marketPrices } },
    }, allSystems, target, { originId: lensOrigin, jumpRangeLY });
  }, [allSystems, marketStock, marketClock, marketPrices, visitedSystems, npcState, lensOrigin, jumpRangeLY]);
  const lensEvaluation = useMemo(() => evaluateOnMap(lens), [evaluateOnMap, lens]);
  const previewEvaluation = useMemo(() => (previewLens ? evaluateOnMap(previewLens) : null), [evaluateOnMap, previewLens]);
  const lensPaint = useMemo(
    () => paintLens(shownLens, previewEvaluation ?? lensEvaluation, allSystems.map(system => system.id)),
    [shownLens, previewEvaluation, lensEvaluation, allSystems],
  );
  const lensViews = useMemo(() => [...builtInViews(lens.good), ...savedViews], [lens.good, savedViews]);
  const lensOriginOptions = useMemo<LensOriginOption[]>(() => {
    const options: LensOriginOption[] = [{ value: currentSystemId, label: `Your location, ${systemById.get(currentSystemId)?.name ?? 'here'}` }];
    if (hqSystemId && hqSystemId !== currentSystemId) options.push({ value: hqSystemId, label: `HQ, ${systemById.get(hqSystemId)?.name ?? 'HQ'}` });
    for (const id of [lensOrigin, selectedId]) {
      if (id && !options.some(option => option.value === id)) options.push({ value: id, label: systemById.get(id)?.name ?? id });
    }
    return options;
  }, [currentSystemId, hqSystemId, lensOrigin, selectedId, systemById]);

  useEffect(() => {
    storeCurrentLens(lens);
  }, [lens]);

  const handleSaveView = useCallback((name: string) => {
    setSavedViews(views => {
      const next = [...views, { id: `saved-${Date.now().toString(36)}`, name, lens, saved: true }];
      storeSavedViews(next);
      return next;
    });
  }, [lens]);

  const handleDeleteView = useCallback((id: string) => {
    setSavedViews(views => {
      const next = views.filter(view => view.id !== id);
      storeSavedViews(next);
      return next;
    });
  }, []);

  const selectLead = useCallback((lead: Lead | null) => {
    setLeadId(lead?.id ?? null);
    if (!lead) return;
    const points = lead.path.map(id => systemById.get(id)).filter((system): system is NonNullable<typeof system> => !!system).map(sysToWorld);
    let span = 0;
    for (const a of points) for (const b of points) span = Math.max(span, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    const middle = lead.path[Math.floor(lead.path.length / 2)] ?? lead.systemId;
    gridRef.current?.focusSystem(middle, { distance: Math.max(LEAD_FOCUS_MIN_DISTANCE, Math.min(LEAD_FOCUS_MAX_DISTANCE, span * LEAD_FOCUS_SPAN_FACTOR)) });
  }, [systemById]);
  const leadMarkers = useMemo<LeadMarker[]>(
    () => leads.map(lead => ({ systemId: lead.systemId, urgent: lead.urgent, selected: lead.id === leadId })),
    [leads, leadId],
  );
  const leadRoute = useMemo(
    () => (selectedLead && selectedLead.path.length >= 2 ? buildActiveRouteFromPath(systemById, selectedLead.path) : null),
    [selectedLead, systemById],
  );
  const menuRoute = useMemo(
    () => (menuPreview && menuPreview.path.length >= 2 ? buildActiveRouteFromPath(systemById, menuPreview.path) : null),
    [menuPreview, systemById],
  );
  const menuActions = useMemo(
    () => (menu ? selectSystemActions(useGameStore.getState().state, allSystems, menu.systemId) : []),
    [menu, allSystems],
  );
  const menuSystem = menu ? systemById.get(menu.systemId) ?? null : null;

  const closeMenu = useCallback(() => {
    setMenu(null);
    setMenuPreview(null);
  }, []);

  const openMenu = useCallback((systemId: string, x: number, y: number) => {
    setHoverPreview(null);
    setMenuPreview(null);
    setMenuToast(null);
    setMenu(previous => ({ systemId, x, y, version: (previous?.version ?? 0) + 1 }));
  }, []);

  const handleLeadClick = useCallback((systemId: string) => {
    const lead = leads.find(candidate => candidate.systemId === systemId && candidate.id === leadId)
      ?? leads.find(candidate => candidate.systemId === systemId);
    if (lead) selectLead(lead);
  }, [leadId, leads, selectLead]);

  useEffect(() => {
    if (!menuToast) return;
    const timer = window.setTimeout(() => setMenuToast(null), MENU_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [menuToast]);

  const focusLensResult = useCallback((id: string) => {
    setTab('intel');
    inspect({ kind: 'system', id, systemId: id });
  }, [inspect]);
  const operations = useMemo(() => {
    const live = useGameStore.getState().state;
    return selectSystemOperations({
      ...live,
      systems: {
        ...live.systems,
        fleet: { ...live.systems.fleet, ships: fleetShipsRecord, fleets: fleetFleetsRecord, tradeRoutes },
        manufacturing: { ...live.systems.manufacturing, queue: manufacturingQueue },
        reprocessing: { ...live.systems.reprocessing, queue: reprocessingQueue },
        factions: { ...live.systems.factions, outposts, homeStationSystemId: hqSystemId },
      },
    }, allSystems);
  }, [allSystems, fleetShipsRecord, fleetFleetsRecord, tradeRoutes, manufacturingQueue, reprocessingQueue, outposts, hqSystemId]);

  const lanes = useMemo(() => {
    const live = useGameStore.getState().state;
    return tradeLanes({
      ...live,
      systems: { ...live.systems, fleet: { ...live.systems.fleet, tradeRoutes, fleets: fleetFleetsRecord } },
    }, allSystems);
  }, [allSystems, tradeRoutes, fleetFleetsRecord]);

  const handleTradeSelect = useCallback((opportunity: TradeOpportunity | null) => {
    setTradePreviewKey(opportunity ? opportunityKey(opportunity) : null);
    if (!opportunity) {
      setActiveRoute(null);
      return;
    }
    setStoredLens(current => ({ ...current, good: opportunity.resourceId, colorBy: current.colorBy ?? 'price' }));
    setActiveRoute(buildActiveRouteFromPath(systemById, opportunity.path));
  }, [systemById]);

  const handleRouteTo = useCallback((systemId: string) => {
    setRouteTo(systemId);
    resetRoute();
    setTab('route');
  }, [resetRoute]);

  const routeToLensResult = useCallback((id: string) => {
    inspect({ kind: 'system', id, systemId: id });
    handleRouteTo(id);
  }, [handleRouteTo, inspect]);

  const tradeFromLensResult = useCallback((id: string) => {
    inspect({ kind: 'system', id, systemId: id });
    setTradePreviewKey(null);
    setTab('trade');
  }, [inspect]);

  const handleMenuPick = useCallback((action: SystemAction) => {
    if (!menu) return;
    const { systemId, x, y } = menu;
    closeMenu();
    if (action.view === 'intel') {
      focusLensResult(systemId);
      return;
    }
    if (action.view === 'trade') {
      tradeFromLensResult(systemId);
      return;
    }
    if (action.view === 'route') {
      routeToLensResult(systemId);
      return;
    }
    if (!action.order) return;
    const outcome = runOrder(action.order, action.fleetName ?? 'The fleet');
    refreshLeads();
    setMenuToast({ ...outcome, x, y });
  }, [closeMenu, focusLensResult, menu, refreshLeads, routeToLensResult, runOrder, tradeFromLensResult]);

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
          {activeTab === 'intel'
            ? view.body
            : activeTab === 'trade' && selectedId
              ? <div className="p-3"><TradeFromHere systemId={selectedId} selectedKey={tradePreviewKey} onSelect={handleTradeSelect} /></div>
              : routePlanner}
        </Inspector>
      )}
    </InspectorTargetView>
  ) : (
    <Inspector eyebrow="Navigation" title="Route planner" onClose={closeInspector} className={cx('h-full', compact && 'rounded-b-none border-x-0 border-b-0')}>
      {routePlanner}
    </Inspector>
  );

  const hoveredSystem = hoverPreview ? systemById.get(hoverPreview.systemId) ?? null : null;
  const lensActive = lens.colorBy !== null || lens.filters.length > 0;
  const lensSummary = lensViews.find(view => sameLens(view.lens, lens))?.name ?? 'Custom';
  const lensPanelProps = {
    lens,
    onLensChange: setStoredLens,
    views: lensViews,
    onSaveView: handleSaveView,
    onDeleteView: handleDeleteView,
    goods: tradeGoods,
    basePrices: marketPrices,
    evaluation: lensEvaluation,
    systemById,
    originId: lensOrigin,
    originOptions: lensOriginOptions,
    onOriginChange: setLensOriginId,
    selectedId,
    onFocus: focusLensResult,
    onRoute: routeToLensResult,
    onTrade: tradeFromLensResult,
    visitedCount: Object.keys(visitedSystems).length,
    onPreview: setPreviewLens,
  };
  const lensPanel = <LensPanel {...lensPanelProps} className="max-h-[50vh] border-b border-surface-600/60" />;
  const lensPanelWithClose = <LensPanel {...lensPanelProps} onClose={() => setLensOpen(false)} className="h-full" />;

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
        activeRoute={menuRoute ?? leadRoute ?? activeRoute}
        warpState={warp}
        warpFromSystem={warpFromSystem}
        warpToSystem={warpToSystem}
        tradeLanes={lanes}
        lensPaint={lensPaint}
        leadMarkers={leadMarkers}
        operations={operations}
        onHoverChange={hoverEnabled ? setHoverPreview : undefined}
        onSystemContextMenu={openMenu}
        onLeadClick={handleLeadClick}
        onZoomThrough={enterSystem}
        onZoomThroughProgress={setZoomPush}
      />

      <div ref={glowRef} aria-hidden className="pointer-events-none absolute z-30 opacity-0" />

      {zoomPush > 0 && selectedId && systemById.get(selectedId) && (
        <ZoomThroughHint fraction={zoomPush} text={`Keep zooming to enter ${systemById.get(selectedId)?.name}`} />
      )}

      {menu && menuSystem && (
        <SystemActionMenu
          key={menu.version}
          system={menuSystem}
          operations={operations.get(menuSystem.id) ?? null}
          actions={menuActions}
          x={menu.x}
          y={menu.y}
          onPreview={setMenuPreview}
          onPick={handleMenuPick}
          onClose={closeMenu}
        />
      )}

      {menuToast && (
        <p
          role="status"
          className={cx(
            'pointer-events-none absolute z-40 max-w-[18rem] -translate-x-1/2 rounded-lg border px-3 py-2 font-ui text-ui-xs shadow-lg',
            menuToast.ok ? 'border-emerald-400/30 bg-surface-900/95 text-emerald-200' : 'border-amber-400/30 bg-surface-900/95 text-amber-200',
          )}
          style={{ left: menuToast.x, top: menuToast.y + 18 }}
        >
          {menuToast.text}
        </p>
      )}

      {!menu && hoverEnabled && hoverPreview && hoveredSystem && (
        <StarSystemHoverCard
          hover={hoverPreview}
          sys={hoveredSystem}
          currentSystem={currentSystem}
          visitedSystems={visitedSystems}
          activeRoute={activeRoute}
          fleetShips={fleetShips}
          playerFleets={playerFleets}
          operations={operations.get(hoveredSystem.id) ?? null}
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
        {!compact && (
          <ActionButton
            size="sm"
            tone={lensOpen ? 'primary' : 'secondary'}
            aria-pressed={lensOpen}
            onClick={() => {
              if (!lensOpen && !lensActive) {
                const starter = lensViews.find(view => view.id === STARTER_VIEW_ID);
                if (starter) setStoredLens(starter.lens);
              }
              setLensOpen(open => !open);
            }}
          >
            Lens{lensActive ? `: ${lensSummary}` : ''}
          </ActionButton>
        )}
        <ActionButton size="sm" aria-pressed={filtersOpen} onClick={() => setFiltersOpen(open => !open)}>
          Filters
        </ActionButton>
        <ActionButton
          size="sm"
          tone={inspectorOpen && activeTab === 'route' ? 'primary' : 'secondary'}
          aria-pressed={inspectorOpen && activeTab === 'route'}
          data-tutorial-anchor="starmap-route-tab"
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

      <Panel
        as="div"
        aria-label="Next moves"
        className={cx(
          'absolute z-20 overflow-hidden',
          compact
            ? cx('inset-x-3 bottom-3 max-h-[45%] overflow-y-auto', inspectorOpen && 'hidden')
            : cx('bottom-3 w-[min(20rem,40%)]', lensOpen ? 'left-[calc(min(20rem,40%)+1.5rem)]' : 'left-3'),
        )}
      >
        <LeadsPanel
          leads={leads}
          selectedId={leadId}
          onSelect={selectLead}
          onConfirm={confirmLead}
          onDismiss={dismissLead}
        />
      </Panel>

      {!compact && lensOpen && (
        <Panel
          as="div"
          aria-label="Map lens"
          className="absolute bottom-3 left-3 top-[4.5rem] z-20 flex w-[min(20rem,40%)] flex-col overflow-hidden"
        >
          {lensPanelWithClose}
        </Panel>
      )}

      <div className={cx(compact && inspectorOpen && 'hidden', 'absolute top-1/2 z-20 flex -translate-y-1/2 flex-col items-center gap-1', inspectorOpen && !compact ? 'right-[calc(min(24rem,45%)+1.5rem)]' : 'right-3')}>
        <span className="font-ui text-ui-2xs font-semibold uppercase tracking-wider text-ink-subtle">Z</span>
        <IconButton label="Raise depth slice" onClick={() => setZSlice(z => Math.min(0.96, z + Z_STEP))}>▲</IconButton>
        <IconButton label="Reset to galactic plane" onClick={() => setZSlice(0.5)}>●</IconButton>
        <IconButton label="Lower depth slice" onClick={() => setZSlice(z => Math.max(0.04, z - Z_STEP))}>▼</IconButton>
        <span className="font-num text-ui-2xs text-ink-subtle">{Math.round(zSlice * 100)}</span>
      </div>

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Map filters" side={compact ? 'bottom' : 'left'}>
        {compact && lensPanel}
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
