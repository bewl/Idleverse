import { create } from 'zustand';
import type { RouteSecurityFilter } from '@/types/faction.types';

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
  | 'skills'
  | 'mining'
  | 'manufacturing'
  | 'reprocessing'
  | 'market'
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

export type EntityType = 'fleet' | 'pilot' | 'ship' | 'wing' | 'skill' | 'resource' | 'system' | 'anomaly' | 'panel';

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
    mode?: 'operations' | 'guidance';
  };
  inbox: {
    activeView?: InboxView;
    selectedNotificationId?: string | null;
    showArchived?: boolean;
  };
  skills: {
    activeCategory?: string;
    selectedSkillId?: string | null;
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

const DEFAULT_PANEL_STATES: PanelStateMap = {
  overview: {
    mode: 'operations',
  },
  inbox: {
    activeView: 'all',
    selectedNotificationId: null,
    showArchived: false,
  },
  skills: {},
  mining: {},
  manufacturing: {},
  reprocessing: {},
  market: {},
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

/** <summary>The stage of the zoom between the galaxy map and a system map: diving into the star, arriving in the system, leaving it, or coming back out onto the galaxy.</summary> */
export type SystemZoomPhase = 'diving' | 'arriving' | 'leaving' | 'emerging';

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
  tutorialOverlayOpen: boolean;
  systemZoom: SystemZoom | null;
  navigate(panelId: PanelId, focus?: FocusTarget): void;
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
  openTutorialOverlay(): void;
  closeTutorialOverlay(): void;
  setPanelState<K extends PanelId>(panelId: K, nextState: Partial<PanelStateMap[K]>): void;
  /** <summary>Opens a system map. From the galaxy map it dives into the star first; from anywhere else, or with reduced motion, it opens straight away.</summary> */
  enterSystem(systemId: string): void;
  /** <summary>Goes from the system map back to the galaxy map with that system selected, zooming out unless reduced motion is on.</summary> */
  leaveSystem(systemId: string): void;
  /** <summary>Moves the zoom to its next stage, or ends it with null.</summary> */
  setSystemZoom(next: SystemZoom | null): void;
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
  tutorialOverlayOpen: true,
  systemZoom: null,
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
      inspectorTarget: inspectorTargetFor(panelId, focus, state.inspectorTarget),
      navigationHistory: shouldPush
        ? [...state.navigationHistory, currentEntry].slice(-24)
        : state.navigationHistory,
    };
  }),
  goBack: () => set((state) => {
    if (state.navigationHistory.length === 0) return state;
    const previousEntry = state.navigationHistory[state.navigationHistory.length - 1];
    return {
      activePanel: previousEntry.panelId,
      scenePanel: sceneFor(previousEntry.panelId, state.scenePanel),
      focusTarget: previousEntry.focusTarget,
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
  openTutorialOverlay: () => set({ tutorialOverlayOpen: true }),
  closeTutorialOverlay: () => set({ tutorialOverlayOpen: false }),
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
    set({ systemZoom: prefersReducedMotion() ? null : { systemId, phase: 'arriving' } });
  },
  leaveSystem: (systemId) => {
    if (prefersReducedMotion()) {
      get().navigate('starmap', { entityType: 'system', entityId: systemId });
      set({ systemZoom: null });
      return;
    }
    set({ systemZoom: { systemId, phase: 'leaving' } });
  },
  setSystemZoom: (next) => set({ systemZoom: next }),
}));
