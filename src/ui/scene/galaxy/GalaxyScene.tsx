import { SPACE_NAME } from '@/game/words';
import { licenceStep } from '@/game/licences/licences.logic';
import { corpFocuses } from '@/game/focus/focus.config';
import { eventRegions } from '@/game/paths/charter.rules';
import type { SystemSecurity } from '@/types/galaxy.types';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { isScenePanel, useUiStore, type InspectorTarget } from '@/stores/uiStore';
import { npcLaneLines } from '@/game/selectors/convoys';
import { formatCountdown } from '@/ui/primitives/format';
import { marketEventForecasts, marketEventLink, marketEventReliefStatus, marketEventSystems, marketEventTitle, marketEventsAt, visibleMarketEvents } from '@/game/selectors/marketEvents';
import { MarketEventBlock } from '@/ui/scene/galaxy/MarketEventCard';
import { marketEventPhaseText, marketEventReliefText } from '@/ui/scene/galaxy/marketEventView';
import type { MarketEventRow, MarketForecastRow } from '@/ui/scene/galaxy/LeadsPanel';
import { useResponsiveViewport } from '@/ui/hooks/useResponsiveViewport';
import { buildSectors, generateGalaxy, getSystemById, systemDistance } from '@/game/galaxy/galaxy.gen';
import { findRoute, unitsToLy } from '@/game/galaxy/route.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import type { RouteSecurityFilter } from '@/types/faction.types';
import {
  DEFAULT_JUMP_RANGE_LY,
  buildActiveRouteFromPath,
  buildSystemLookup,
  sysToWorld,
  G3_XZ,
  type ActiveRoute,
  type GalaxyGridHandle,
  type HoverPreview,
  type MapFilters,
  type MarketEventLinkLine,
  type RouteDispatchFeedback,
} from '@/ui/scene/galaxy/galaxyMap.model';
import { fadeIn } from '@/ui/scene/mapFlight';
import { GalaxyGridView, type JobLabel, type LeadMarker } from '@/ui/scene/galaxy/GalaxyGridView';
import { FleetJobBar, JobBanner, JobPanel } from '@/ui/scene/galaxy/FleetJobMode';
import { jobLabelText, moveOption, useFleetJobs, useFleetSummary } from '@/ui/scene/galaxy/fleetJobHooks';
import { FLEET_JOB_LABEL, jobCost, type FleetJobKind, type JobOption } from '@/game/selectors/fleetJobs';
import type { LensPaint } from '@/ui/scene/galaxy/lensView';
import { LeadsPanel, type MoveHover } from '@/ui/scene/galaxy/LeadsPanel';
import type { MapHighlight, MapRect } from '@/ui/scene/galaxy/mapHighlight';
import { mapPanelLayout } from '@/ui/scene/galaxy/mapPanelLayout';
import { useLeads } from '@/ui/scene/galaxy/useLeads';
import { leadSystemIds, type Lead } from '@/game/selectors/leads';
import { selectScans } from '@/game/selectors/scans';
import { selectSystemOperations } from '@/game/selectors/operations';
import { selectSystemActions, type SystemAction } from '@/game/selectors/systemActions';
import { SystemActionMenu } from '@/ui/scene/galaxy/SystemActionMenu';
import { useMapOrders, type MapOrderOutcome } from '@/ui/scene/galaxy/useMapOrders';
import { FilterPanel, RoutePlanner, StarSystemHoverCard } from '@/ui/scene/galaxy/mapControls';
import { InspectorTargetView } from '@/ui/inspector/InspectorContent';
import { decisionRoutePath, useSystemDecision } from '@/ui/inspector/systemDecisionHooks';
import { opportunityKey, tradeGoodIds, tradeLanes, type TradeOpportunity } from '@/game/selectors/trade';
import { evaluateLens, type MapLens } from '@/game/selectors/mapLens';
import { STARTER_VIEW_ID, builtInViews, loadCurrentLens, loadSavedViews, overlayForLens, paintLens, sameLens, storeCurrentLens, storeSavedViews, type LensView } from '@/ui/scene/galaxy/lensView';
import { LensPanel, type LensOriginOption } from '@/ui/scene/galaxy/LensPanel';
import { TradeFromHere } from '@/ui/scene/galaxy/TradeFromHere';
import type { TradeEntry } from '@/ui/scene/galaxy/tradeView';
import { ActionButton, IconButton, Inspector, Panel, Segmented, Sheet, cx } from '@/ui/primitives';

type InspectorTab = 'intel' | 'route' | 'trade';

const INSPECTOR_TABS: ReadonlyArray<{ value: InspectorTab; label: string }> = [
  { value: 'intel', label: 'Intel' },
  { value: 'trade', label: 'Buy & trade' },
  { value: 'route', label: 'Route' },
];

const DEFAULT_FILTERS: MapFilters = {
  highsec: true,
  lowsec: true,
  nullsec: true,
  showLabels: true,
  showRegions: true,
  showTerritories: true,
  showJumpLines: true,
  showMarketEvents: true,
  showConvoys: true,
  onlyVisited: false,
  onlyWithBelts: false,
  hasNullOres: false,
  showOperations: true,
  onlyOperations: false,
};

const LEAD_FOCUS_MIN_DISTANCE = 110;
const LEAD_FOCUS_MAX_DISTANCE = 280;
const LEAD_FOCUS_SPAN_FACTOR = 2.4;
const PHONE_HOME_DISTANCE = 110;
const PHONE_HOME_FLY_MS = 1200;
let phoneHomeShown = false;
const MENU_TOAST_MS = 3500;
const NO_LEAD_MARKERS: LeadMarker[] = [];
const MAP_COVER_SELECTOR = '[data-map-cover]';
const SEARCH_RESULT_LIMIT = 8;
const SEARCH_SECURITY: Record<SystemSecurity, { label: string; tone: string }> = {
  highsec: { label: SPACE_NAME.highsec, tone: 'text-emerald-300' },
  lowsec: { label: SPACE_NAME.lowsec, tone: 'text-amber-300' },
  nullsec: { label: SPACE_NAME.nullsec, tone: 'text-rose-300' },
};
const PANELS_IN_MS = 260;
const MARKET_EVENT_REFRESH_MS = 60_000;
const EVENT_FOCUS_SPAN_FACTOR = 4.5;
const INSPECTOR_EXPANDED_KEY = 'idleverse-inspector-expanded';
const SHEET_SWIPE_PX = 28;

function distanceText(distanceLY: number): string {
  return Math.round(distanceLY) < 1 ? 'here' : `${Math.round(distanceLY)} LY`;
}

function loadInspectorExpanded(): boolean {
  try {
    return window.localStorage.getItem(INSPECTOR_EXPANDED_KEY) === '1';
  } catch {
    return false;
  }
}

function storeInspectorExpanded(expanded: boolean): void {
  try {
    window.localStorage.setItem(INSPECTOR_EXPANDED_KEY, expanded ? '1' : '0');
  } catch {
    return;
  }
}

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
  const foundedAt = useGameStore(s => s.state.corp.foundedAt);
  const corp = useGameStore(s => s.state.corp);
  const eventMinute = useGameStore(s => Math.floor(s.state.lastUpdatedAt / MARKET_EVENT_REFRESH_MS));
  const eventRelief = useGameStore(s => s.state.galaxy.eventRelief);
  const eventZones = useGameStore(s => eventRegions(s.state));
  const npcLanes = useGameStore(s => s.state.galaxy.npcLanes);
  const marketEvents = useMemo(
    () => visibleMarketEvents(seed, eventMinute * MARKET_EVENT_REFRESH_MS, foundedAt, { visitedSystems, currentSystemId }, eventRelief, eventZones),
    [seed, eventMinute, foundedAt, visitedSystems, currentSystemId, eventRelief, eventZones],
  );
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
  const stationGoods = useGameStore(s => s.state.systems.market.stationGoods);

  const inspectorTarget = useUiStore(s => s.inspectorTarget);
  const inspect = useUiStore(s => s.inspect);
  const navigate = useUiStore(s => s.navigate);
  const away = useUiStore(s => s.scenePanel !== 'starmap');
  const peekSystem = useUiStore(s => s.peekSystem);
  const crossTo = useUiStore(s => s.crossTo);
  const systemZoom = useUiStore(s => s.systemZoom);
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

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filters, setFilters] = useState<MapFilters>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null);
  const [tab, setTab] = useState<InspectorTab>(() => savedPanelState.rightTab ?? 'intel');
  const [inspectorExpanded, setInspectorExpanded] = useState(loadInspectorExpanded);
  const inspectorPanelRef = useRef<HTMLDivElement>(null);
  const sheetDragStart = useRef<number | null>(null);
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
  const [tradeEntry, setTradeEntry] = useState<TradeEntry | null>(null);
  const { leads, dismiss: dismissLead, confirm: confirmLead, refresh: refreshLeads, only: onlyPath, setOnly: setOnlyPath } = useLeads(allSystems);
  const runOrder = useMapOrders();
  const [menu, setMenu] = useState<{ systemId: string; x: number; y: number; version: number } | null>(null);
  const [menuPreview, setMenuPreview] = useState<SystemAction | null>(null);
  const [menuToast, setMenuToast] = useState<(MapOrderOutcome & { x: number; y: number }) | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const selectedLead = leads.find(lead => lead.id === leadId) ?? null;
  const [moveHover, setMoveHover] = useState<MoveHover | null>(null);
  const [mapCovers, setMapCovers] = useState<MapRect[]>([]);
  const [routeOpen, setRouteOpen] = useState(() => savedPanelState.rightTab === 'route');
  const [routeFrom, setRouteFrom] = useState<string | null>(() => savedPanelState.routeFrom ?? currentSystemId);
  const [routeTo, setRouteTo] = useState<string | null>(() => savedPanelState.routeTo ?? null);
  const [routeFilter, setRouteFilter] = useState<RouteSecurityFilter>(() => savedPanelState.routeFilter ?? 'shortest');
  const [routeFleetId, setRouteFleetId] = useState<string | null>(() => savedPanelState.routeFleetId ?? null);
  const [jumpRangeLY, setJumpRangeLY] = useState(DEFAULT_JUMP_RANGE_LY);
  const [jumpDepth, setJumpDepth] = useState(1);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [routeComputed, setRouteComputed] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<RouteDispatchFeedback | null>(null);
  const gridRef = useRef<GalaxyGridHandle>(null);
  const mapSelectionRef = useRef(false);
  const focusedSystemRef = useRef<string | null>(null);

  const selectedId = targetSystemId(inspectorTarget, fleetLocations);
  const inspectorOpen = !dockOpen && (inspectorTarget !== null || routeOpen);
  const rootRef = useRef<HTMLDivElement>(null);
  const [mapWidth, setMapWidth] = useState(viewport.width);
  const panels = mapPanelLayout(mapWidth, inspectorOpen, lensOpen);
  const activeTab = inspectorTarget ? tab : 'route';
  const inspectorFull = inspectorTarget?.kind !== 'system' || activeTab !== 'intel' || inspectorExpanded;

  const fleetJob = useUiStore(s => s.fleetJob);
  const goodsRequest = useUiStore(s => s.goodsRequest);
  const clearGoodsRequest = useUiStore(s => s.clearGoodsRequest);
  const startFleetJob = useUiStore(s => s.startFleetJob);
  const pickFleetJobPlace = useUiStore(s => s.pickFleetJobPlace);
  const endFleetJob = useUiStore(s => s.endFleetJob);
  const [jobOutcome, setJobOutcome] = useState<MapOrderOutcome | null>(null);
  const barFleetId = fleetJob?.fleetId ?? (inspectorOpen && inspectorTarget?.kind === 'fleet' ? inspectorTarget.id : null);
  const barFleet = barFleetId ? fleetFleetsRecord[barFleetId] ?? null : null;
  const fleetJobs = useFleetJobs(barFleet ? barFleet.id : null);
  const barSummary = useFleetSummary(barFleet ? barFleet.id : null);
  const activeJob = fleetJob ? fleetJobs.find(job => job.kind === fleetJob.kind) ?? null : null;
  const jobOptions = useMemo(() => activeJob?.options ?? [], [activeJob]);
  const pickedOption = useMemo<JobOption | null>(() => {
    if (!fleetJob?.pickedId || !barFleet) return null;
    if (fleetJob.kind === 'move') return moveOption(barFleet.id, barFleet.currentSystemId, fleetJob.pickedId, systemById.get(fleetJob.pickedId)?.name ?? fleetJob.pickedId);
    return jobOptions.find(option => option.id === fleetJob.pickedId) ?? null;
  }, [barFleet, fleetJob, jobOptions, systemById]);
  const hoverOption = fleetJob && hoverPreview ? jobOptions.find(option => option.systemId === hoverPreview.systemId) ?? null : null;
  const jobRoute = useMemo(() => {
    const path = (hoverOption ?? pickedOption)?.path;
    return path && path.length >= 2 ? buildActiveRouteFromPath(systemById, path) : null;
  }, [hoverOption, pickedOption, systemById]);
  const jobPaint = useMemo(() => {
    if (!fleetJob || fleetJob.kind === 'move' || jobOptions.length === 0) return null;
    const best = Math.max(1, ...jobOptions.map(option => option.payoff?.amount ?? 1));
    const lit = new Map(jobOptions.map(option => [option.systemId, option]));
    const paint = new Map<string, LensPaint>();
    for (const system of allSystems) {
      const option = lit.get(system.id);
      paint.set(system.id, option
        ? { color: '#22d3ee', glow: 0.45 + 0.55 * Math.min(1, (option.payoff?.amount ?? best / 2) / best), dim: false, unknown: false }
        : { color: '#64748b', glow: 0, dim: true, unknown: !visitedSystems[system.id] });
    }
    return paint;
  }, [allSystems, fleetJob, jobOptions, visitedSystems]);
  const jobLabels = useMemo<JobLabel[]>(() => {
    if (!fleetJob) return [];
    const labels = jobOptions.map(option => ({
      systemId: option.systemId,
      text: jobLabelText(option, option.kind),
      selected: option.id === pickedOption?.id,
    }));
    if (fleetJob.kind === 'move' && pickedOption) labels.push({ systemId: pickedOption.systemId, text: 'Move here', selected: true });
    return labels;
  }, [fleetJob, jobOptions, pickedOption]);
  const jobCostText = pickedOption && barFleet && fleetJob ? jobCost(useGameStore.getState().state, barFleet.id, fleetJob.kind, pickedOption.systemId) : null;

  const pickJobAt = useCallback((systemId: string) => {
    if (!fleetJob || !barFleet) return;
    setJobOutcome(null);
    if (fleetJob.kind === 'move') {
      if (systemId !== barFleet.currentSystemId) pickFleetJobPlace(systemId);
      return;
    }
    const option = jobOptions.find(candidate => candidate.systemId === systemId);
    if (option) pickFleetJobPlace(option.id);
  }, [barFleet, fleetJob, jobOptions, pickFleetJobPlace]);

  const chooseJob = useCallback((kind: FleetJobKind) => {
    if (!barFleetId) return;
    setJobOutcome(null);
    if (fleetJob?.kind === kind) {
      endFleetJob();
      return;
    }
    startFleetJob(barFleetId, kind);
    const job = fleetJobs.find(candidate => candidate.kind === kind);
    if (kind === 'haul' && job?.options[0]) pickFleetJobPlace(job.options[0].id);
  }, [barFleetId, endFleetJob, fleetJob, fleetJobs, pickFleetJobPlace, startFleetJob]);

  const jobFocusKey = useRef<string | null>(null);
  useEffect(() => {
    if (!fleetJob || !barFleet) {
      jobFocusKey.current = null;
      return;
    }
    const key = `${fleetJob.fleetId}|${fleetJob.kind}`;
    if (jobFocusKey.current === key || (fleetJob.kind !== 'move' && jobOptions.length === 0)) return;
    jobFocusKey.current = key;
    const ids = [barFleet.currentSystemId, ...jobOptions.map(option => option.systemId)];
    const points = ids.map(id => systemById.get(id)).filter((system): system is NonNullable<typeof system> => !!system).map(sysToWorld);
    let span = 0;
    for (const a of points) for (const b of points) span = Math.max(span, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    gridRef.current?.focusSystem(barFleet.currentSystemId, { distance: Math.max(LEAD_FOCUS_MIN_DISTANCE, Math.min(LEAD_FOCUS_MAX_DISTANCE * 1.6, span * LEAD_FOCUS_SPAN_FACTOR)) });
  }, [barFleet, fleetJob, jobOptions, systemById]);

  const startPickedJob = useCallback(() => {
    if (!pickedOption || !barFleet) return;
    const outcome = runOrder(pickedOption.order, barFleet.name);
    setJobOutcome(outcome);
    if (!outcome.ok) return;
    endFleetJob();
    refreshLeads();
  }, [barFleet, endFleetJob, pickedOption, refreshLeads, runOrder]);

  useEffect(() => {
    if (!fleetJob) return;
    if (inspectorTarget?.kind !== 'fleet' || inspectorTarget.id !== fleetJob.fleetId || !fleetFleetsRecord[fleetJob.fleetId]) endFleetJob();
  }, [endFleetJob, fleetFleetsRecord, fleetJob, inspectorTarget]);

  useEffect(() => {
    if (!fleetJob) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') endFleetJob(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [endFleetJob, fleetJob]);

  useEffect(() => {
    if (!jobOutcome || fleetJob) return;
    const timer = window.setTimeout(() => setJobOutcome(null), 4000);
    return () => window.clearTimeout(timer);
  }, [fleetJob, jobOutcome]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const measure = () => {
      if (root.clientWidth > 0) setMapWidth(root.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    storeInspectorExpanded(inspectorExpanded);
  }, [inspectorExpanded]);

  useEffect(() => {
    if (!inspectorOpen || !selectedId) return;
    const frame = requestAnimationFrame(() => {
      const holder = inspectorPanelRef.current;
      const panel = holder?.querySelector('aside');
      const root = holder?.parentElement;
      if (!panel || !root) return;
      const covered = panel.getBoundingClientRect();
      const origin = root.getBoundingClientRect();
      gridRef.current?.keepVisible(selectedId, {
        left: covered.left - origin.left,
        top: covered.top - origin.top,
        right: covered.right - origin.left,
        bottom: covered.bottom - origin.top,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [compact, inspectorFull, inspectorOpen, selectedId]);

  const expandInspector = useCallback(() => setInspectorExpanded(true), []);
  const collapseInspector = useCallback(() => {
    setTab('intel');
    setInspectorExpanded(false);
  }, []);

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
    if (!compact || phoneHomeShown || !hqSystemId || selectedId) return;
    phoneHomeShown = true;
    gridRef.current?.focusSystem(hqSystemId, { distance: PHONE_HOME_DISTANCE, durationMs: PHONE_HOME_FLY_MS });
  }, [compact, hqSystemId, selectedId]);

  useEffect(() => {
    if (!hoverEnabled) setHoverPreview(null);
  }, [hoverEnabled]);

  useEffect(() => {
    if (systemZoom?.phase !== 'diving') return;
    setHoverPreview(null);
    gridRef.current?.diveInto(systemZoom.systemId);
  }, [systemZoom]);

  const wasAway = useRef(away);
  useEffect(() => {
    if (wasAway.current === away) return;
    wasAway.current = away;
    if (away) return;
    if (!useUiStore.getState().openSystemId) gridRef.current?.standBack();
    if (rootRef.current) fadeIn([...rootRef.current.children].slice(1), PANELS_IN_MS);
  }, [away]);

  const crossIn = useCallback((systemId: string) => crossTo('system', systemId), [crossTo]);

  const warpFromSystem = useMemo(() => (warp ? systemById.get(warp.fromSystemId) ?? null : null), [systemById, warp]);
  const warpToSystem = useMemo(() => (warp ? systemById.get(warp.toSystemId) ?? null : null), [systemById, warp]);

  const resetRoute = useCallback(() => {
    setActiveRoute(null);
    setRouteComputed(false);
    setDispatchFeedback(null);
  }, []);

  const handleSystemClick = useCallback((id: string) => {
    if (fleetJob) {
      pickJobAt(id);
      return;
    }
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
  }, [activeTab, fleetJob, inspect, inspectorOpen, inspectorTarget, pickJobAt, resetRoute]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    const fleetsBySystem = new Map<string, number>();
    for (const fleet of playerFleets) fleetsBySystem.set(fleet.currentSystemId, (fleetsBySystem.get(fleet.currentSystemId) ?? 0) + 1);
    return allSystems
      .filter(system => (system.id === currentSystemId || visitedSystems[system.id]) && system.name.toLowerCase().includes(query))
      .map(system => {
        const fleets = fleetsBySystem.get(system.id) ?? 0;
        return {
          id: system.id,
          name: system.name,
          security: system.security,
          starts: system.name.toLowerCase().startsWith(query),
          jumps: system.id === hqSystemId ? 'HQ' : fleets > 0 ? `${fleets} fleet${fleets === 1 ? '' : 's'}` : '',
        };
      })
      .sort((a, b) => Number(b.starts) - Number(a.starts) || a.name.localeCompare(b.name))
      .slice(0, SEARCH_RESULT_LIMIT);
  }, [allSystems, currentSystemId, hqSystemId, playerFleets, searchQuery, visitedSystems]);

  const pickSearchResult = useCallback((systemId: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    gridRef.current?.focusSystem(systemId, { distance: LEAD_FOCUS_MIN_DISTANCE });
    if (inspectorTarget?.kind === 'system' && inspectorTarget.id === systemId) return;
    handleSystemClick(systemId);
  }, [handleSystemClick, inspectorTarget]);

  const lensOrigin = lensOriginId && systemById.has(lensOriginId) ? lensOriginId : currentSystemId;
  const evaluateOnMap = useCallback((target: MapLens) => {
    const live = useGameStore.getState().state;
    return evaluateLens({
      ...live,
      lastUpdatedAt: marketClock * 60_000,
      galaxy: { ...live.galaxy, marketStock, visitedSystems, npcLanes, npcGroupStates: npcState },
      systems: { ...live.systems, market: { ...live.systems.market, prices: marketPrices } },
    }, allSystems, target, { originId: lensOrigin, jumpRangeLY });
  }, [allSystems, marketStock, marketClock, marketPrices, visitedSystems, npcLanes, npcState, lensOrigin, jumpRangeLY]);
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
    setMoveHover(null);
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
  const cardDecision = useSystemDecision(inspectorOpen && inspectorTarget?.kind === 'system' && activeTab === 'intel' ? inspectorTarget.id : null);
  const cardRoute = useMemo(() => {
    const path = decisionRoutePath(cardDecision);
    return path ? buildActiveRouteFromPath(systemById, path) : null;
  }, [cardDecision, systemById]);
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
    if (fleetJob) {
      pickJobAt(systemId);
      return;
    }
    const lead = leads.find(candidate => candidate.systemId === systemId && candidate.id === leadId)
      ?? leads.find(candidate => candidate.systemId === systemId);
    if (lead) selectLead(lead);
  }, [fleetJob, leadId, leads, pickJobAt, selectLead]);

  useEffect(() => {
    if (!menuToast) return;
    const timer = window.setTimeout(() => setMenuToast(null), MENU_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [menuToast]);

  const [focusEventId, setFocusEventId] = useState<string | null>(null);
  const focusEvent = useMemo(() => marketEvents.find(mark => mark.id === focusEventId && mark.known) ?? null, [focusEventId, marketEvents]);
  const hoverEvents = useMemo(() => {
    const system = hoverPreview ? systemById.get(hoverPreview.systemId) : undefined;
    return system && filters.showMarketEvents ? marketEventsAt(marketEvents, system) : [];
  }, [filters.showMarketEvents, hoverPreview, marketEvents, systemById]);
  const linkedEvent = hoverEvents[0] ?? (filters.showMarketEvents ? focusEvent : null);
  const eventLink = useMemo(
    () => {
      if (!linkedEvent) return null;
      const live = useGameStore.getState().state;
      return marketEventLink({ ...live, lastUpdatedAt: marketClock * 60_000, galaxy: { ...live.galaxy, visitedSystems } }, allSystems, linkedEvent);
    },
    [linkedEvent, allSystems, marketClock, visitedSystems],
  );
  const npcCorps = useGameStore(s => s.state.galaxy.npcCorps);
  const npcRoutes = useMemo(
    () => {
      const live = useGameStore.getState().state;
      return npcLaneLines({ ...live, lastUpdatedAt: marketClock * 60_000, galaxy: { ...live.galaxy, visitedSystems, npcLanes, npcCorps, eventRelief } }, allSystems);
    },
    [allSystems, marketClock, visitedSystems, npcLanes, npcCorps, eventRelief],
  );
  const npcLens = shownLens.colorBy === 'npcTraffic';
  const npcGood = npcLens ? shownLens.npcGood ?? '' : '';
  const convoys = useMemo(() => (npcGood ? npcRoutes.filter(line => line.good === npcGood) : npcRoutes), [npcGood, npcRoutes]);
  const openCorporation = useCallback((corpId: string) => navigate('corporations', { entityType: 'panel', entityId: corpId }), [navigate]);
  const eventLinkLine = useMemo<MarketEventLinkLine | null>(() => {
    if (!linkedEvent || !eventLink) return null;
    return eventLink.role === 'supplier'
      ? { fromId: eventLink.systemId, toId: linkedEvent.centerSystemId, kind: linkedEvent.kind }
      : { fromId: linkedEvent.centerSystemId, toId: eventLink.systemId, kind: linkedEvent.kind };
  }, [eventLink, linkedEvent]);
  const eventRows = useMemo<MarketEventRow[]>(() => {
    const knowledge = { visitedSystems, currentSystemId };
    return marketEvents
      .filter(mark => mark.known)
      .map(mark => {
        const centre = systemById.get(mark.centerSystemId);
        const distanceLY = centre ? unitsToLy(systemDistance(currentSystem, centre)) : Infinity;
        const charted = mark.centerSystemId === knowledge.currentSystemId || !!knowledge.visitedSystems[mark.centerSystemId];
        const where = centre ? (charted ? centre.name : `in ${centre.regionName}`) : 'Unknown';
        return { mark, distanceLY, where };
      })
      .sort((a, b) => a.distanceLY - b.distanceLY)
      .map(({ mark, distanceLY, where }) => ({
        id: mark.id,
        kind: mark.kind,
        title: marketEventTitle(mark),
        place: Number.isFinite(distanceLY) ? `${where} · ${distanceText(distanceLY)}` : where,
        phase: marketEventReliefText(mark) ?? marketEventPhaseText(mark, eventMinute * MARKET_EVENT_REFRESH_MS),
      }));
  }, [currentSystem, currentSystemId, eventMinute, marketEvents, systemById, visitedSystems]);

  useEffect(() => {
    if (focusEvent && selectedId !== focusEvent.centerSystemId) setFocusEventId(null);
  }, [focusEvent, selectedId]);

  const openMarketEvent = useCallback((id: string) => {
    const mark = marketEvents.find(candidate => candidate.id === id && candidate.known);
    if (!mark) return;
    setFocusEventId(id);
    setFilters(current => (current.showMarketEvents ? current : { ...current, showMarketEvents: true }));
    setPreviewLens(null);
    const good = mark.goods.find(candidate => tradeGoods.includes(candidate));
    setStoredLens(current => (good ? { ...current, colorBy: 'price', good, filters: [] } : { ...current, colorBy: 'events', filters: [] }));
    if (!compact) setLensOpen(true);
    setTab('intel');
    if (selectedId !== mark.centerSystemId) mapSelectionRef.current = true;
    inspect({ kind: 'system', id: mark.centerSystemId, systemId: mark.centerSystemId });
    const span = mark.radius * G3_XZ * EVENT_FOCUS_SPAN_FACTOR;
    gridRef.current?.focusSystem(mark.centerSystemId, { distance: Math.max(LEAD_FOCUS_MIN_DISTANCE, Math.min(LEAD_FOCUS_MAX_DISTANCE, span)) });
  }, [compact, inspect, marketEvents, selectedId, tradeGoods]);

  const intelLevel = useGameStore(s => licenceStep(s.state, 'market-forecasts'));
  const postWatch = useGameStore(s => Object.values(s.state.systems.factions.outposts ?? {}).filter(post => !post.damagedAt).map(post => post.systemId).sort().join('|'));
  const forecasts = useMemo(() => {
    if (intelLevel <= 0 && postWatch === '') return [];
    const live = useGameStore.getState().state;
    return marketEventForecasts({ ...live, lastUpdatedAt: eventMinute * MARKET_EVENT_REFRESH_MS, galaxy: { ...live.galaxy, visitedSystems } });
  }, [eventMinute, intelLevel, postWatch, visitedSystems]);
  const forecastRows = useMemo<MarketForecastRow[]>(() => forecasts
    .map(forecast => {
      const centre = systemById.get(forecast.centerSystemId);
      const distanceLY = centre ? unitsToLy(systemDistance(currentSystem, centre)) : Infinity;
      const where = forecast.exact && centre
        ? `${centre.name} · ${distanceText(distanceLY)}${forecast.watchedBy ? ` · seen by ${forecast.watchedBy}` : ''}`
        : `somewhere in ${forecast.regionName}`;
      return {
        id: forecast.id,
        kind: forecast.kind,
        title: marketEventTitle({ ...forecast, known: true }),
        place: where,
        when: `starts in ${formatCountdown((forecast.startMs - eventMinute * MARKET_EVENT_REFRESH_MS) / 1000)}`,
        systemId: forecast.exact ? forecast.centerSystemId : null,
      };
    }), [currentSystem, eventMinute, forecasts, systemById]);
  const hoverMove = useCallback((row: MoveHover | null) => {
    setMoveHover(row);
    const root = rootRef.current;
    if (!row || !root) return;
    const origin = root.getBoundingClientRect();
    setMapCovers([...root.querySelectorAll(MAP_COVER_SELECTOR)].map(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top };
    }));
  }, []);
  const hoveredLead = moveHover?.type === 'lead' ? leads.find(lead => lead.id === moveHover.id) ?? null : null;
  const hoveredIds = hoveredLead
    ? leadSystemIds(hoveredLead, useGameStore.getState().state.systems.fleet.tradeRoutes ?? []).join('|')
    : moveHover?.type === 'event'
      ? marketEvents.find(mark => mark.id === moveHover.id)?.centerSystemId ?? ''
      : moveHover?.type === 'forecast' ? forecastRows.find(row => row.id === moveHover.id)?.systemId ?? '' : '';
  const highlight = useMemo<MapHighlight | null>(
    () => (hoveredIds === '' ? null : { systemIds: hoveredIds.split('|'), covers: mapCovers }),
    [hoveredIds, mapCovers],
  );
  const hoverPath = hoveredLead && hoveredIds !== '' && hoveredLead.path.length >= 2 ? hoveredLead.path.join('|') : '';
  const hoverRoute = useMemo(() => (hoverPath === '' ? null : buildActiveRouteFromPath(systemById, hoverPath.split('|'))), [hoverPath, systemById]);

  const forecastMarks = useMemo(() => forecasts.filter(forecast => forecast.exact), [forecasts]);
  const openForecast = useCallback((systemId: string) => {
    setFilters(current => (current.showMarketEvents ? current : { ...current, showMarketEvents: true }));
    setTab('intel');
    if (selectedId !== systemId) mapSelectionRef.current = true;
    inspect({ kind: 'system', id: systemId, systemId });
    gridRef.current?.focusSystem(systemId, { distance: LEAD_FOCUS_MAX_DISTANCE });
  }, [inspect, selectedId]);

  const focusLensResult = useCallback((id: string) => {
    setTab('intel');
    inspect({ kind: 'system', id, systemId: id });
  }, [inspect]);
  const scanKey = useGameStore(s => selectScans(s.state, s.state.lastUpdatedAt).filter(scan => scan.signals !== 0).map(scan => `${scan.systemId}=${Math.floor(scan.progress * 100)}`).join('|'));
  const scans = useMemo(() => new Map(scanKey.split('|').filter(Boolean).map(entry => { const [id, percent] = entry.split('='); return [id, Number(percent) / 100] as const; })), [scanKey]);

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
        market: { ...live.systems.market, stationGoods },
      },
    }, allSystems);
  }, [allSystems, fleetShipsRecord, fleetFleetsRecord, tradeRoutes, manufacturingQueue, reprocessingQueue, outposts, stationGoods, hqSystemId]);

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

  const planRouteTo = useCallback((id: string) => {
    inspect({ kind: 'system', id, systemId: id });
    handleRouteTo(id);
  }, [handleRouteTo, inspect]);

  const openTradeTab = useCallback((id: string) => {
    inspect({ kind: 'system', id, systemId: id });
    setTradePreviewKey(null);
    setTradeEntry(null);
    setTab('trade');
  }, [inspect]);

  const openTradeEntry = useCallback((entry: TradeEntry) => {
    setTradePreviewKey(null);
    setTradeEntry(entry);
    setTab('trade');
    setInspectorExpanded(true);
  }, []);

  useEffect(() => {
    if (!goodsRequest) return;
    openTradeEntry({ systemId: goodsRequest, view: 'goods' });
    clearGoodsRequest();
  }, [clearGoodsRequest, goodsRequest, openTradeEntry]);

  const handleMenuPick = useCallback((action: SystemAction) => {
    if (!menu) return;
    const { systemId, x, y } = menu;
    closeMenu();
    if (action.view === 'intel') {
      focusLensResult(systemId);
      return;
    }
    if (action.view === 'trade') {
      openTradeTab(systemId);
      return;
    }
    if (action.view === 'route') {
      planRouteTo(systemId);
      return;
    }
    if (!action.order) return;
    const outcome = runOrder(action.order, action.fleetName ?? 'The fleet');
    refreshLeads();
    setMenuToast({ ...outcome, x, y });
  }, [closeMenu, focusLensResult, menu, refreshLeads, planRouteTo, runOrder, openTradeTab]);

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

  const selectedEntry = tradeEntry?.systemId === selectedId ? tradeEntry : null;
  const tabs = inspectorTarget ? (
    <Segmented mode="tabs" label="Inspector view" options={INSPECTOR_TABS} value={activeTab} onChange={value => { setTradeEntry(null); setTab(value); setInspectorExpanded(true); }} />
  ) : null;

  const inspectorContent = inspectorTarget ? (
    <InspectorTargetView target={inspectorTarget} onRouteTo={handleRouteTo} onTrade={openTradeEntry}>
      {view => {
        const full = !view.summary || activeTab !== 'intel' || (inspectorExpanded && !!view.body);
        const canToggle = !!view.summary && (!!view.body || activeTab !== 'intel');
        return (
          <Inspector
            eyebrow={view.eyebrow}
            title={view.title}
            status={<div className="flex flex-col gap-2">{view.status}{(full || !compact) && tabs}</div>}
            actions={canToggle ? (
              <IconButton label={full ? 'Show less' : 'Show more'} aria-expanded={full} onClick={full ? collapseInspector : expandInspector}>
                <span aria-hidden className="text-ui-sm">{full ? '▴' : '▾'}</span>
              </IconButton>
            ) : null}
            onClose={closeInspector}
            footer={activeTab === 'intel' ? view.footer : null}
            fill={activeTab === 'trade' && !!selectedId}
            className={cx('pointer-events-auto', full ? 'h-full' : 'max-h-full', compact && 'rounded-b-none border-x-0 border-b-0')}
          >
            {activeTab === 'intel'
              ? (full ? <>{view.summary}{view.body}</> : <div className="pb-3">{view.summary}</div>)
              : activeTab === 'trade' && selectedId
                ? (
                  <TradeFromHere
                    key={`${selectedId}|${selectedEntry?.view ?? ''}|${selectedEntry?.good ?? ''}`}
                    systemId={selectedId}
                    selectedKey={tradePreviewKey}
                    onSelect={handleTradeSelect}
                    initialGood={selectedEntry?.good ?? (lens.good || undefined)}
                    initialView={selectedEntry?.view}
                  />
                )
                : routePlanner}
          </Inspector>
        );
      }}
    </InspectorTargetView>
  ) : (
    <Inspector eyebrow="Navigation" title="Route planner" onClose={closeInspector} className={cx('pointer-events-auto h-full', compact && 'rounded-b-none border-x-0 border-b-0')}>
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
    visitedCount: Object.keys(visitedSystems).length,
    onPreview: setPreviewLens,
  };
  const lensPanel = <LensPanel {...lensPanelProps} className="max-h-[50vh] border-b border-surface-600/60" />;
  const lensPanelWithClose = <LensPanel {...lensPanelProps} onClose={() => setLensOpen(false)} className="h-full" />;

  return (
    <div ref={rootRef} className="galaxy-scene absolute inset-0" data-away={away}>
      <GalaxyGridView
        ref={gridRef}
        allSystems={allSystems}
        systemById={systemById}
        sectors={sectors}
        currentSystemId={currentSystemId}
        visitedSystems={visitedSystems}
        filters={filters}
        searchQuery={searchQuery}
        onSystemClick={handleSystemClick}
        selectedId={selectedId}
        jumpRangeLY={jumpRangeLY}
        jumpDepth={jumpDepth}
        overlay={overlay}
        fleetShips={fleetShips}
        playerFleets={playerFleets}
        highlight={highlight}
        activeRoute={menuRoute ?? hoverRoute ?? leadRoute ?? (activeTab === 'route' ? activeRoute : jobRoute ?? cardRoute ?? activeRoute)}
        warpState={warp}
        warpFromSystem={warpFromSystem}
        warpToSystem={warpToSystem}
        tradeLanes={lanes}
        lensPaint={jobPaint ?? lensPaint}
        leadMarkers={fleetJob ? NO_LEAD_MARKERS : leadMarkers}
        jobLabels={jobLabels}
        operations={operations}
        scans={scans}
        marketEvents={marketEvents}
        forecasts={forecastMarks}
        eventLink={eventLinkLine}
        convoys={convoys}
        npcLens={npcLens}
        onShipClick={openCorporation}
        onEventClick={openMarketEvent}
        onHoverChange={hoverEnabled ? setHoverPreview : undefined}
        onSystemContextMenu={openMenu}
        onLeadClick={handleLeadClick}
        onOpenSystem={away ? undefined : peekSystem}
        onCrossIn={crossIn}
      />

      {menu && menuSystem && (
        <SystemActionMenu
          key={menu.version}
          system={menuSystem}
          charted={menuSystem.id === currentSystemId || !!visitedSystems[menuSystem.id]}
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
          right={inspectorOpen && !compact ? 'calc(min(24rem, 45%) + 1.5rem)' : '0.75rem'}
          sys={hoveredSystem}
          currentSystem={currentSystem}
          visitedSystems={visitedSystems}
          activeRoute={activeRoute}
          fleetShips={fleetShips}
          playerFleets={playerFleets}
          operations={operations.get(hoveredSystem.id) ?? null}
          eventBlock={hoverEvents[0] ? (
            <MarketEventBlock
              state={useGameStore.getState().state}
              mark={hoverEvents[0]}
              system={hoveredSystem}
              charted={hoveredSystem.id === currentSystemId || !!visitedSystems[hoveredSystem.id]}
              reached={marketEventSystems(allSystems, hoverEvents[0]).length}
              link={eventLink}
              linkName={eventLink ? systemById.get(eventLink.systemId)?.name ?? null : null}
              relief={marketEventReliefStatus(useGameStore.getState().state, hoverEvents[0])}
              extra={hoverEvents.length - 1}
            />
          ) : null}
        />
      )}

      <Panel
        as="div"
        aria-label="Map controls"
        className={cx(
          'absolute left-3 top-3 z-20 flex items-center gap-2 p-2',
          (compact || warp) && 'flex-wrap',
          inspectorOpen && !compact ? 'max-w-[calc(100%-min(24rem,45%)-2.25rem)]' : 'max-w-[calc(100%-1.5rem)]',
        )}
      >
        <div className={cx('relative', compact ? 'min-w-0 flex-1' : 'w-44 min-w-[5rem] shrink')}>
          <input
            type="search"
            value={searchQuery}
            onChange={event => { setSearchQuery(event.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
            onKeyDown={event => {
              if (event.key === 'Enter' && searchResults[0]) pickSearchResult(searchResults[0].id);
              if (event.key === 'Escape') setSearchOpen(false);
            }}
            placeholder="Search systems"
            aria-label="Search systems"
            aria-expanded={searchOpen && searchResults.length > 0}
            aria-controls="system-search-results"
            className="h-9 w-full text-ellipsis rounded-lg border border-surface-600 bg-surface-900 px-3 font-ui text-ui-sm text-ink placeholder:text-ink-subtle focus:border-cyan-400/60 focus:outline-none"
          />
          {searchOpen && searchQuery.trim().length > 0 && (
            <ul id="system-search-results" role="listbox" aria-label="Matching systems" className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[80vw] overflow-hidden rounded-lg border border-surface-600 bg-surface-900 py-1 shadow-xl">
              {searchResults.map(result => (
                <li key={result.id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => pickSearchResult(result.id)}
                    className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left font-ui text-ui-sm hover:bg-surface-800"
                  >
                    <span className="min-w-0 flex-1 truncate text-ink-strong">{result.name}</span>
                    <span className={cx('shrink-0 text-ui-2xs', SEARCH_SECURITY[result.security].tone)}>{SEARCH_SECURITY[result.security].label}</span>
                    <span className="shrink-0 font-num text-ui-2xs text-ink-subtle">{result.jumps}</span>
                  </button>
                </li>
              ))}
              {searchResults.length === 0 && <li className="px-3 py-1.5 font-ui text-ui-xs text-ink-muted">No charted system matches. Uncharted systems show their name once a fleet visits.</li>}
            </ul>
          )}
        </div>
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

      {fleetJob && barFleet && (
        <div className={cx('pointer-events-none absolute z-30', compact ? 'inset-x-0 top-[4.25rem]' : 'left-3 top-[4.5rem]')}>
          <JobBanner fleetName={barFleet.name} kind={fleetJob.kind} count={jobOptions.length} onCancel={endFleetJob} compact={compact} />
        </div>
      )}

      {jobOutcome && !fleetJob && (
        <p
          role="status"
          className={cx(
            'pointer-events-none absolute left-1/2 top-[4.5rem] z-40 max-w-[22rem] -translate-x-1/2 rounded-lg border px-3 py-2 font-ui text-ui-xs shadow-lg',
            jobOutcome.ok ? 'border-emerald-400/30 bg-surface-900/95 text-emerald-200' : 'border-amber-400/30 bg-surface-900/95 text-amber-200',
          )}
        >
          {jobOutcome.text}
        </p>
      )}

      {!compact && barFleet && fleetJobs.length > 0 && (
        <div className="absolute bottom-3 z-[21]" style={{ left: panels.movesLeft, width: panels.jobBarWidth }}>
          <FleetJobBar fleetName={barFleet.name} jobs={fleetJobs} summary={barSummary} activeKind={fleetJob?.kind ?? null} onPick={chooseJob} compact={false} />
        </div>
      )}

      <Panel
        as="div"
        data-map-cover
        aria-label="Next moves"
        className={cx(
          'absolute z-[21] overflow-hidden',
          compact
            ? cx('inset-x-3 bottom-3 max-h-[45%] overflow-y-auto', inspectorOpen && 'hidden')
            : cx('bottom-3', barFleet && fleetJobs.length > 0 && 'hidden'),
        )}
        style={compact ? undefined : { left: panels.movesLeft, width: panels.movesWidth }}
      >
        <LeadsPanel
          leads={leads}
          selectedId={leadId}
          onSelect={selectLead}
          onHover={hoverMove}
          onConfirm={confirmLead}
          onDismiss={dismissLead}
          events={eventRows}
          activeEventId={focusEvent?.id ?? null}
          onEventSelect={openMarketEvent}
          forecasts={forecastRows}
          onForecastSelect={openForecast}
          focuses={corpFocuses(corp)}
          only={onlyPath}
          onOnly={setOnlyPath}
          tight={!compact && panels.tight}
        />
      </Panel>

      {!compact && lensOpen && (
        <Panel
          as="div"
          data-map-cover
          aria-label="Map lens"
          className="absolute left-3 top-[4.5rem] z-20 flex flex-col overflow-hidden"
          style={{ width: panels.lensWidth, bottom: panels.lensBottom }}
        >
          {lensPanelWithClose}
        </Panel>
      )}

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Map filters" side={compact ? 'bottom' : 'left'}>
        {compact && lensPanel}
        <FilterPanel
          filters={filters}
          onChange={setFilters}
          layout="sheet"
          jumpRangeLY={jumpRangeLY}
          onJumpRangeChange={ly => { setDispatchFeedback(null); setJumpRangeLY(ly); }}
          fleetJumpRangeLY={fleetJumpRangeLY}
          jumpDepth={jumpDepth}
          onJumpDepthChange={setJumpDepth}
        />
      </Sheet>

      {inspectorOpen && (
        <div
          ref={inspectorPanelRef}
          data-map-cover
          className={cx(
            'pointer-events-none absolute z-30 flex flex-col',
            compact
              ? cx('inset-x-0 bottom-0 justify-end', inspectorFull ? 'h-[75%]' : 'max-h-[45%]')
              : inspectorFull ? 'bottom-3 right-3 top-3 w-[min(24rem,45%)]' : 'right-3 top-3 max-h-[calc(100%-1.5rem)] w-[min(24rem,45%)]',
          )}
        >
          {compact && inspectorTarget?.kind === 'system' && (
            <div
              role="button"
              tabIndex={0}
              aria-label={inspectorFull ? 'Show less' : 'Show more'}
              className="pointer-events-auto relative z-10 -mb-4 flex h-6 shrink-0 touch-none items-start justify-center"
              onPointerDown={event => { sheetDragStart.current = event.clientY; }}
              onPointerCancel={() => { sheetDragStart.current = null; }}
              onPointerUp={event => {
                const start = sheetDragStart.current;
                sheetDragStart.current = null;
                if (start === null) return;
                const dy = event.clientY - start;
                if (dy < -SHEET_SWIPE_PX) expandInspector();
                else if (dy > SHEET_SWIPE_PX) { if (inspectorFull) collapseInspector(); else closeInspector(); }
                else if (inspectorFull) collapseInspector();
                else expandInspector();
              }}
              onKeyDown={event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                if (inspectorFull) collapseInspector(); else expandInspector();
              }}
            >
              <span className="mt-1.5 h-1 w-10 rounded-full bg-slate-300/80" />
            </div>
          )}
          {compact && barFleet && fleetJobs.length > 0 && (
            <FleetJobBar fleetName={barFleet.name} jobs={fleetJobs} summary={barSummary} activeKind={fleetJob?.kind ?? null} onPick={chooseJob} compact />
          )}
          {fleetJob && barFleet ? (
            <Inspector
              eyebrow="Give a job"
              title={`${FLEET_JOB_LABEL[fleetJob.kind]} · ${barFleet.name}`}
              onClose={endFleetJob}
              className={cx('pointer-events-auto min-h-0 flex-1', compact && 'rounded-b-none border-x-0 border-b-0')}
            >
              <JobPanel
                fleetName={barFleet.name}
                kind={fleetJob.kind}
                option={pickedOption}
                options={jobOptions}
                cost={jobCostText}
                outcome={jobOutcome}
                onPick={option => { setJobOutcome(null); pickFleetJobPlace(fleetJob.kind === 'move' ? option.systemId : option.id); }}
                onStart={startPickedJob}
                onCancel={endFleetJob}
              />
            </Inspector>
          ) : inspectorContent}
        </div>
      )}
    </div>
  );
}
