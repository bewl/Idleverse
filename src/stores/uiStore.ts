import type { FocusId } from '@/game/focus/focus.config';
import type { PathsTab } from '@/game/selectors/leads';
import type { TimeWindow } from '@/game/history/window';
import type { HqRange } from '@/ui/features/hq/model/range';
import { DEFAULT_CHOICES, type HqChoices, type HqPath } from '@/ui/features/hq/model/types';
import { create } from 'zustand';
import type { RouteSecurityFilter } from '@/types/faction.types';
import type { FleetJobKind } from '@/game/selectors/fleetJobs';

const INFO_SECTION_STORAGE_KEY = 'idleverse-ui-collapsed-info-sections';
const DISMISSED_PROGRESS_PROMPTS_STORAGE_KEY = 'idleverse-ui-dismissed-progress-prompts';

function loadCollapsedInfoSections(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(INFO_SECTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(([, value]) => typeof value === 'boolean'),
    ) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function persistCollapsedInfoSections(next: Record<string, boolean>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INFO_SECTION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

function loadDismissedProgressPrompts(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DISMISSED_PROGRESS_PROMPTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(([, value]) => typeof value === 'boolean'),
    ) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function persistDismissedProgressPrompts(next: Record<string, boolean>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISSED_PROGRESS_PROMPTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

// ─── Types ─────────────────────────────────────────────────────────────────

export type PanelId =
  | 'overview'
  | 'inbox'
  | 'licences'
  | 'tree'
  | 'mining'
  | 'manufacturing'
  | 'reprocessing'
  | 'market'
  | 'corporations'
  | 'paths'
  | 'fleet'
  | 'starmap'
  | 'system';

export type ScenePanelId = Extract<PanelId, 'starmap' | 'system' | 'overview'>;

export const SCENE_PANEL_IDS: readonly ScenePanelId[] = ['starmap', 'system', 'overview'];

export function isScenePanel(panelId: PanelId): panelId is ScenePanelId {
  return (SCENE_PANEL_IDS as readonly PanelId[]).includes(panelId);
}

function sceneFor(panelId: PanelId, fallback: ScenePanelId): ScenePanelId {
  return isScenePanel(panelId) ? panelId : fallback;
}

export type EntityType = 'fleet' | 'pilot' | 'ship' | 'wing' | 'licence' | 'resource' | 'system' | 'anomaly' | 'panel';

export type InspectorKind = 'system' | 'belt' | 'fleet' | 'station';

export interface InspectorTarget {
  kind: InspectorKind;
  id: string;
  systemId: string | null;
}

function inspectorTargetFor(panelId: PanelId, focus: FocusTarget | undefined, current: InspectorTarget | null): InspectorTarget | null {
  if (panelId !== 'starmap' || !focus) return current;
  if (focus.entityType === 'system') return { kind: 'system', id: focus.entityId, systemId: focus.entityId };
  if (focus.entityType === 'fleet') return { kind: 'fleet', id: focus.entityId, systemId: null };
  return current;
}

export type InboxView = 'all' | 'unread' | 'alerts' | 'messages';

export type FocusTarget = {
  entityType: EntityType;
  entityId: string;
  panelSection?: string;
  parentEntityId?: string;
};

export interface PanelStateMap {
  overview: {
    /** <summary>The page HQ is on; empty for the Overview.</summary> */
    path: HqPath;
    range: HqRange;
    /** <summary>The stretch dragged on a chart, for the custom range.</summary> */
    picked: TimeWindow | null;
    /** <summary>When HQ was last looked at before this visit.</summary> */
    visitFrom: number | null;
    choices: HqChoices;
  };
  inbox: {
    activeView?: InboxView;
    selectedNotificationId?: string | null;
    showArchived?: boolean;
  };
  licences: Record<string, never>;
  tree: {
    /** <summary>The path whose tree is open; the main focus until one is picked.</summary> */
    path?: FocusId;
    /** <summary>The node picked in each tree.</summary> */
    picked?: Partial<Record<FocusId, number>>;
  };
  mining: Record<string, never>;
  manufacturing: {
    tab?: 'lines' | 'recipes' | 'blueprints';
  };
  reprocessing: {
    selectedOre?: string;
  };
  market: {
    activeTab?: 'listings' | 'routes';
  };
  corporations: {
    selectedCorpId?: string | null;
  };
  paths: {
    tab?: PathsTab;
    regionIndex?: number | null;
  };
  fleet: {
    activeTab?: 'fleets' | 'pilots' | 'ships' | 'operations';
    expandedId?: string | null;
    selectedWingId?: string | null;
  };
  starmap: {
    selectedId?: string | null;
    rightTab?: 'intel' | 'route' | 'trade';
    routeFrom?: string | null;
    routeTo?: string | null;
    routeFleetId?: string | null;
    routeFilter?: RouteSecurityFilter;
  };
  system: {
    viewingSystemId?: string;
    selectedBodyId?: string | null;
    activeTab?: 'orrery' | 'anomalies';
  };
}

export interface NavigationHistoryEntry {
  id: string;
  panelId: PanelId;
  focusTarget: FocusTarget | null;
  panelState: PanelStateMap[PanelId];
}

export interface ActiveToastEntry {
  notificationId: string;
  expiresAt: number;
}

/** <summary>One good in a sale receipt: how much went and how far its local price moved.</summary> */
export interface SaleReceiptLine {
  resourceId: string;
  units: number;
  isk: number;
  priceChange: number;
}

/** <summary>What the player's latest manual sale paid. Sales made within a moment of each other, as with Sell everything, share one receipt.</summary> */
export interface SaleReceipt {
  id: number;
  at: number;
  isk: number;
  lines: SaleReceiptLine[];
}

const SALE_RECEIPT_MERGE_MS = 1500;

/** <summary>A job being given to a fleet on the galaxy map: which fleet, which job, and the place picked for it so far.</summary> */
export interface FleetJobMode {
  fleetId: string;
  kind: FleetJobKind;
  /** <summary>The picked place's option id, or for Move the picked system's id; null until one is picked.</summary> */
  pickedId: string | null;
}

const DEFAULT_PANEL_STATES: PanelStateMap = {
  overview: { path: [], range: '24h', picked: null, visitFrom: null, choices: DEFAULT_CHOICES },
  inbox: {
    activeView: 'all',
    selectedNotificationId: null,
    showArchived: false,
  },
  licences: {},
  tree: {},
  mining: {},
  manufacturing: {},
  reprocessing: {},
  market: {},
  corporations: {},
  paths: {},
  fleet: {},
  starmap: {},
  system: {},
};

function createHistoryEntry(
  panelId: PanelId,
  focusTarget: FocusTarget | null,
  panelState: PanelStateMap[PanelId],
): NavigationHistoryEntry {
  return {
    id: `${panelId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    panelId,
    focusTarget,
    panelState,
  };
}

function focusTargetEquals(left: FocusTarget | null, right: FocusTarget | null): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.entityType === right.entityType
    && left.entityId === right.entityId
    && left.panelSection === right.panelSection
    && left.parentEntityId === right.parentEntityId;
}

function routeEquals(left: NavigationHistoryEntry, right: NavigationHistoryEntry): boolean {
  return left.panelId === right.panelId
    && focusTargetEquals(left.focusTarget, right.focusTarget)
    && JSON.stringify(left.panelState) === JSON.stringify(right.panelState);
}

/** <summary>Which way a zoom the player asked for with a button is going: into a system, or back out to the galaxy.</summary> */
export type SystemZoomPhase = 'diving' | 'leaving';

/** <summary>A zoom between the galaxy map and one system that is playing now.</summary> */
export interface SystemZoom {
  systemId: string;
  phase: SystemZoomPhase;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// ─── Store ─────────────────────────────────────────────────────────────────

interface UiStore {
  activePanel: PanelId;
  scenePanel: ScenePanelId;
  focusTarget: FocusTarget | null;
  inspectorTarget: InspectorTarget | null;
  /** DEV-only: multiplier applied to the 1 s tick interval. Default 1.0. */
  devTimeScale: number;
  collapsedInfoSections: Record<string, boolean>;
  dismissedProgressPrompts: Record<string, boolean>;
  panelStates: PanelStateMap;
  navigationHistory: NavigationHistoryEntry[];
  activeToasts: ActiveToastEntry[];
  systemZoom: SystemZoom | null;
  /** <summary>The system drawn together with the galaxy map while the camera is close to its star.</summary> */
  openSystemId: string | null;
  lastSale: SaleReceipt | null;
  fleetJob: FleetJobMode | null;
  navigate(panelId: PanelId, focus?: FocusTarget): void;
  /** <summary>Opens a page of HQ. Back returns to where the player was.</summary> */
  openHq(path: HqPath): void;
  closeDock(): void;
  inspect(target: InspectorTarget | null): void;
  goBack(): void;
  restoreHistory(historyId: string): void;
  clearFocus(): void;
  setDevTimeScale(scale: number): void;
  setInfoSectionCollapsed(sectionId: string, collapsed: boolean): void;
  toggleInfoSection(sectionId: string): void;
  dismissProgressPrompt(promptId: string): void;
  restoreProgressPrompt(promptId: string): void;
  queueNotificationToasts(notificationIds: string[], durationMs?: number): void;
  dismissNotificationToast(notificationId: string): void;
  pruneNotificationToasts(now?: number): void;
  setPanelState<K extends PanelId>(panelId: K, nextState: Partial<PanelStateMap[K]>): void;
  /** <summary>Opens a system map. From the galaxy map it dives into the star first; from anywhere else, or with reduced motion, it opens straight away.</summary> */
  enterSystem(systemId: string): void;
  /** <summary>Goes from the system map back to the galaxy map with that system selected, zooming out unless reduced motion is on.</summary> */
  leaveSystem(systemId: string): void;
  /** <summary>Ends a zoom that was asked for with a button.</summary> */
  endSystemZoom(): void;
  /** <summary>Shows a system opening up around its star on the galaxy map, or closes it with null.</summary> */
  peekSystem(systemId: string | null): void;
  /** <summary>Hands the player from the galaxy map to a system, or back, in the middle of a zoom. Nothing else on screen changes.</summary> */
  crossTo(scene: 'system' | 'starmap', systemId: string): void;
  /** <summary>Adds a manual sale to the latest receipt, or starts a new one when the last sale was more than a moment ago.</summary> */
  recordSale(line: SaleReceiptLine, now?: number): void;
  /** <summary>Starts giving a fleet a job on the galaxy map: the map opens with the fleet selected and the job's places lit up.</summary> */
  startFleetJob(fleetId: string, kind: FleetJobKind): void;
  /** <summary>Picks a place for the job being given, or clears the pick with null.</summary> */
  pickFleetJobPlace(pickedId: string | null): void;
  /** <summary>Leaves fleet job mode.</summary> */
  endFleetJob(): void;
  /** <summary>The system whose waiting goods the galaxy map should show; null once the map has switched to them.</summary> */
  goodsRequest: string | null;
  /** <summary>Opens the galaxy map on the corporation's goods at a system, in the card's Trade tab.</summary> */
  openSystemGoods(systemId: string): void;
  /** <summary>Marks the requested goods as shown.</summary> */
  clearGoodsRequest(): void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  activePanel: 'starmap',
  scenePanel: 'starmap',
  focusTarget: null,
  inspectorTarget: null,
  devTimeScale: 1.0,
  collapsedInfoSections: loadCollapsedInfoSections(),
  dismissedProgressPrompts: loadDismissedProgressPrompts(),
  panelStates: DEFAULT_PANEL_STATES,
  navigationHistory: [],
  activeToasts: [],
  systemZoom: null,
  openSystemId: null,
  lastSale: null,
  fleetJob: null,
  startFleetJob: (fleetId, kind) => set((state) => ({
    fleetJob: { fleetId, kind, pickedId: null },
    activePanel: 'starmap',
    scenePanel: 'starmap',
    focusTarget: null,
    inspectorTarget: { kind: 'fleet', id: fleetId, systemId: null },
    navigationHistory: state.activePanel === 'starmap' ? state.navigationHistory : [...state.navigationHistory, createHistoryEntry(state.activePanel, state.focusTarget, state.panelStates[state.activePanel])].slice(-24),
  })),
  pickFleetJobPlace: (pickedId) => set((state) => (state.fleetJob ? { fleetJob: { ...state.fleetJob, pickedId } } : {})),
  endFleetJob: () => set({ fleetJob: null }),
  goodsRequest: null,
  openSystemGoods: (systemId) => {
    get().navigate('starmap', { entityType: 'system', entityId: systemId });
    set({ goodsRequest: systemId });
  },
  clearGoodsRequest: () => set({ goodsRequest: null }),
  recordSale: (line, now = Date.now()) => set((state) => {
    const last = state.lastSale;
    if (last && now - last.at <= SALE_RECEIPT_MERGE_MS) {
      return { lastSale: { id: last.id, at: now, isk: last.isk + line.isk, lines: [...last.lines.filter(entry => entry.resourceId !== line.resourceId), line] } };
    }
    return { lastSale: { id: (last?.id ?? 0) + 1, at: now, isk: line.isk, lines: [line] } };
  }),
  navigate: (panelId, focus) => set((state) => {
    const currentEntry = createHistoryEntry(
      state.activePanel,
      state.focusTarget,
      state.panelStates[state.activePanel],
    );
    const nextEntry = createHistoryEntry(panelId, focus ?? null, state.panelStates[panelId]);
    const lastEntry = state.navigationHistory[state.navigationHistory.length - 1] ?? null;
    const shouldPush = !routeEquals(currentEntry, nextEntry)
      && (!lastEntry || !routeEquals(lastEntry, currentEntry));

    return {
      activePanel: panelId,
      scenePanel: sceneFor(panelId, state.scenePanel),
      focusTarget: focus ?? null,
      openSystemId: null,
      systemZoom: null,
      inspectorTarget: inspectorTargetFor(panelId, focus, state.inspectorTarget),
      navigationHistory: shouldPush
        ? [...state.navigationHistory, currentEntry].slice(-24)
        : state.navigationHistory,
    };
  }),
  openHq: (path) => set((state) => {
    if (state.activePanel === 'overview' && state.panelStates.overview.path.join('/') === path.join('/')) return state;
    return {
      activePanel: 'overview',
      scenePanel: 'overview',
      focusTarget: null,
      openSystemId: null,
      systemZoom: null,
      panelStates: { ...state.panelStates, overview: { ...state.panelStates.overview, path } },
      navigationHistory: [...state.navigationHistory, createHistoryEntry(state.activePanel, state.focusTarget, state.panelStates[state.activePanel])].slice(-24),
    };
  }),
  goBack: () => set((state) => {
    if (state.navigationHistory.length === 0) return state;
    const previousEntry = state.navigationHistory[state.navigationHistory.length - 1];
    return {
      activePanel: previousEntry.panelId,
      scenePanel: sceneFor(previousEntry.panelId, state.scenePanel),
      focusTarget: previousEntry.focusTarget,
      openSystemId: null,
      systemZoom: null,
      panelStates: {
        ...state.panelStates,
        [previousEntry.panelId]: previousEntry.panelState,
      },
      navigationHistory: state.navigationHistory.slice(0, -1),
    };
  }),
  restoreHistory: (historyId) => set((state) => {
    const index = state.navigationHistory.findIndex(entry => entry.id === historyId);
    if (index < 0) return state;
    const targetEntry = state.navigationHistory[index];
    return {
      activePanel: targetEntry.panelId,
      scenePanel: sceneFor(targetEntry.panelId, state.scenePanel),
      focusTarget: targetEntry.focusTarget,
      panelStates: {
        ...state.panelStates,
        [targetEntry.panelId]: targetEntry.panelState,
      },
      navigationHistory: state.navigationHistory.slice(0, index),
    };
  }),
  closeDock: () => set((state) => (
    isScenePanel(state.activePanel)
      ? state
      : { activePanel: state.scenePanel, focusTarget: null }
  )),
  inspect: (target) => set({ inspectorTarget: target }),
  clearFocus: () => set({ focusTarget: null }),
  setDevTimeScale: (scale) => set({ devTimeScale: scale }),
  setInfoSectionCollapsed: (sectionId, collapsed) => set((state) => {
    const next = { ...state.collapsedInfoSections, [sectionId]: collapsed };
    persistCollapsedInfoSections(next);
    return { collapsedInfoSections: next };
  }),
  toggleInfoSection: (sectionId) => set((state) => {
    const next = { ...state.collapsedInfoSections, [sectionId]: !state.collapsedInfoSections[sectionId] };
    persistCollapsedInfoSections(next);
    return { collapsedInfoSections: next };
  }),
  dismissProgressPrompt: (promptId) => set((state) => {
    const next = { ...state.dismissedProgressPrompts, [promptId]: true };
    persistDismissedProgressPrompts(next);
    return { dismissedProgressPrompts: next };
  }),
  restoreProgressPrompt: (promptId) => set((state) => {
    const next = { ...state.dismissedProgressPrompts };
    delete next[promptId];
    persistDismissedProgressPrompts(next);
    return { dismissedProgressPrompts: next };
  }),
  queueNotificationToasts: (notificationIds, durationMs = 7000) => set((state) => {
    const existingIds = new Set(state.activeToasts.map(entry => entry.notificationId));
    const now = Date.now();
    const nextEntries = notificationIds
      .filter(notificationId => !existingIds.has(notificationId))
      .map(notificationId => ({ notificationId, expiresAt: now + durationMs }));
    if (nextEntries.length === 0) return state;
    return {
      activeToasts: [...state.activeToasts, ...nextEntries].slice(-4),
    };
  }),
  dismissNotificationToast: (notificationId) => set((state) => ({
    activeToasts: state.activeToasts.filter(entry => entry.notificationId !== notificationId),
  })),
  pruneNotificationToasts: (now = Date.now()) => set((state) => ({
    activeToasts: state.activeToasts.filter(entry => entry.expiresAt > now),
  })),
  setPanelState: (panelId, nextState) => set((state) => ({
    panelStates: {
      ...state.panelStates,
      [panelId]: {
        ...state.panelStates[panelId],
        ...nextState,
      },
    },
  })),
  enterSystem: (systemId) => {
    const focus: FocusTarget = { entityType: 'system', entityId: systemId };
    if (get().activePanel === 'starmap' && !prefersReducedMotion()) {
      set({ systemZoom: { systemId, phase: 'diving' } });
      return;
    }
    get().navigate('system', focus);
  },
  leaveSystem: (systemId) => {
    if (prefersReducedMotion()) {
      get().navigate('starmap', { entityType: 'system', entityId: systemId });
      return;
    }
    set({ systemZoom: { systemId, phase: 'leaving' } });
  },
  endSystemZoom: () => set({ systemZoom: null }),
  peekSystem: (systemId) => set((state) => (state.openSystemId === systemId ? state : { openSystemId: systemId })),
  crossTo: (scene, systemId) => {
    if (scene === 'system') get().setPanelState('system', { viewingSystemId: systemId, selectedBodyId: null });
    get().navigate(scene);
    set((state) => ({
      openSystemId: systemId,
      inspectorTarget: scene === 'starmap' && state.inspectorTarget?.kind === 'system' && state.inspectorTarget.id !== systemId ? { kind: 'system', id: systemId, systemId } : state.inspectorTarget,
    }));
  },
}));
