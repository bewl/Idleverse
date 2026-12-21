import { useEffect, useLayoutEffect, useMemo, useRef, useState, type WheelEvent } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { warpEtaSeconds } from '@/game/galaxy/travel.logic';
import { selectFleetSummaries } from '@/game/selectors/fleets';
import { ANOMALY_LABEL, beltDeposits, systemStructures, visibleAnomalies } from '@/game/selectors/system';
import { ActionButton, cx, formatCountdown, useNow } from '@/ui/primitives';
import { SECURITY_LABEL, systemIndexFromId } from '@/ui/inspector/inspectorData';
import { anomalyPoint, fleetPoint, layoutSystem } from '@/ui/scene/system/systemLayout';
import { SystemBackdrop, SystemScene, type SceneMarker, type SystemSelection } from '@/ui/scene/system/SystemScene';
import { SystemCard } from '@/ui/scene/system/SystemCard';
import { STAR_COL, secColor } from '@/ui/scene/galaxy/galaxyMap.model';
import { GLOW_PEAK, GLOW_PEAK_SCALE, ZoomThroughHint, starGlowStyle } from '@/ui/scene/zoomTransition';

const ARRIVE_MS = 850;
const LEAVE_MS = 600;
const LEAVE_PUSH_TOTAL = 260;
const LEAVE_PUSH_STEP_MAX = 120;
const LEAVE_PUSH_RESET_MS = 900;
const STAGE_START_SCALE = 0.05;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setSize(current => (current.width === node.clientWidth && current.height === node.clientHeight ? current : { width: node.clientWidth, height: node.clientHeight }));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function SystemViewInner() {
  const state = useGameStore(s => s.state);
  const deployPos = useGameStore(s => s.deployPOS);
  const galaxy = state.galaxy!;
  const saved = useUiStore(s => s.panelStates.system);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const navigate = useUiStore(s => s.navigate);
  const systemZoom = useUiStore(s => s.systemZoom);
  const setSystemZoom = useUiStore(s => s.setSystemZoom);
  const leaveSystem = useUiStore(s => s.leaveSystem);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const zoomHandledRef = useRef<string | null>(null);
  const leavePush = useRef<{ amount: number; timer: number | null }>({ amount: 0, timer: null });
  const [leaveFraction, setLeaveFraction] = useState(0);
  const now = useNow();
  const [containerRef, size] = useSize<HTMLDivElement>();

  const systemId = saved.viewingSystemId ?? galaxy.currentSystemId;
  const [selection, setSelection] = useState<SystemSelection | null>(() => (saved.selectedBodyId ? { kind: 'body', id: saved.selectedBodyId } : null));

  const previousCurrent = useRef(galaxy.currentSystemId);
  useEffect(() => {
    if (previousCurrent.current === galaxy.currentSystemId) return;
    previousCurrent.current = galaxy.currentSystemId;
    setPanelState('system', { viewingSystemId: galaxy.currentSystemId, selectedBodyId: null });
    setSelection(null);
  }, [galaxy.currentSystemId, setPanelState]);

  useEffect(() => {
    const bodyId = saved.selectedBodyId;
    if (!bodyId) return;
    setSelection(current => (current?.kind === 'body' && current.id === bodyId ? current : { kind: 'body', id: bodyId }));
  }, [saved.selectedBodyId]);

  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.entityType === 'system') {
      setPanelState('system', { viewingSystemId: focusTarget.entityId, selectedBodyId: focusTarget.parentEntityId ?? null });
      setSelection(focusTarget.parentEntityId ? { kind: 'body', id: focusTarget.parentEntityId } : null);
      clearFocus();
    } else if (focusTarget.entityType === 'fleet') {
      const fleet = state.systems.fleet.fleets[focusTarget.entityId];
      if (fleet) {
        setPanelState('system', { viewingSystemId: fleet.currentSystemId, selectedBodyId: null });
        setSelection({ kind: 'fleet', id: fleet.id });
      }
      clearFocus();
    }
  }, [focusTarget, clearFocus, setPanelState, state.systems.fleet.fleets]);

  const select = (next: SystemSelection | null) => {
    setSelection(next);
    setPanelState('system', { selectedBodyId: next?.kind === 'body' ? next.id : null });
  };

  const system = useMemo(() => getSystemById(galaxy.seed, systemId), [galaxy.seed, systemId]);
  const layout = useMemo(
    () => (size.width > 0 && size.height > 0 ? layoutSystem(system, size.width, size.height) : null),
    [system, size.width, size.height],
  );
  const structures = systemStructures(state, system, systemIndexFromId(system.id));
  const fleets = useMemo(() => selectFleetSummaries(state).filter(fleet => fleet.systemId === system.id), [state, system.id]);
  const anomalies = visibleAnomalies(state, system.id);

  const markers = useMemo<SceneMarker[]>(() => {
    if (!layout) return [];
    const list: SceneMarker[] = [];
    if (structures.station) {
      list.push({
        key: 'station',
        selection: { kind: 'station' },
        point: layout.stationPoint,
        glyph: 'station',
        label: structures.station.name,
        detail: structures.isHq ? 'Corp HQ' : structures.isDocked ? 'docked' : structures.isRegistered ? 'registered' : 'station',
        tone: structures.isHq ? 'amber' : 'slate',
      });
    }
    if (structures.outpost) {
      list.push({
        key: 'outpost',
        selection: { kind: 'outpost' },
        point: layout.outpostPoint,
        glyph: 'outpost',
        label: structures.outpost.name,
        detail: structures.isOutpostHq ? 'Corp HQ' : 'outpost',
        tone: 'violet',
      });
    }
    for (const anomaly of anomalies) {
      list.push({
        key: `anomaly-${anomaly.id}`,
        selection: { kind: 'anomaly', id: anomaly.id },
        point: anomalyPoint(layout, anomaly.id),
        glyph: anomaly.revealed ? 'anomaly' : 'signal',
        label: anomaly.revealed ? ANOMALY_LABEL[anomaly.type] : 'Unknown signal',
        detail: anomaly.revealed ? 'ready' : `scanned ${Math.round(anomaly.scanProgress)}%`,
        tone: anomaly.revealed ? 'violet' : 'slate',
      });
    }
    const slots = new Map<string, number>();
    for (const fleet of fleets) {
      const fleetState = state.systems.fleet.fleets[fleet.id];
      const beltId = fleetState?.shipIds
        .map(shipId => state.systems.fleet.ships[shipId])
        .find(ship => ship?.activity === 'mining' && ship.assignedBeltId)?.assignedBeltId ?? null;
      const bodyId = beltId ? system.bodies.find(body => body.beltIds.includes(beltId))?.id ?? null : null;
      const slotKey = bodyId ?? 'parked';
      const slot = slots.get(slotKey) ?? 0;
      slots.set(slotKey, slot + 1);
      list.push({
        key: `fleet-${fleet.id}`,
        selection: { kind: 'fleet', id: fleet.id },
        point: fleetPoint(layout, bodyId, slot),
        glyph: 'fleet',
        label: fleet.name,
        detail: fleet.state === 'mining' ? 'mining' : fleet.state === 'transit' ? 'leaving' : fleet.state,
        accent: fleet.holdFraction !== null && fleet.holdFraction >= 0.6 ? `hold ${Math.round(fleet.holdFraction * 100)}%` : undefined,
        tone: fleet.holdFraction !== null && fleet.holdFraction >= 0.9 ? 'amber' : 'cyan',
      });
    }
    return list;
  }, [layout, structures.station, structures.outpost, structures.isHq, structures.isDocked, structures.isRegistered, structures.isOutpostHq, anomalies, fleets, state.systems.fleet, system.bodies]);

  const beltNotes = useMemo(() => {
    const notes: Record<string, { text: string; tone: 'cyan' | 'slate' | 'amber' }> = {};
    for (const body of system.bodies) {
      if (body.type !== 'asteroid-belt') continue;
      const deposits = beltDeposits(state, system.id, body);
      if (deposits.some(deposit => deposit.status === 'mining')) notes[body.id] = { text: 'mining', tone: 'cyan' };
      else if (deposits.length > 0 && deposits.every(deposit => deposit.status === 'locked')) notes[body.id] = { text: 'locked', tone: 'slate' };
      else if (deposits.some(deposit => deposit.status === 'depleted')) notes[body.id] = { text: 'mined out', tone: 'amber' };
    }
    return notes;
  }, [state, system]);

  useLayoutEffect(() => {
    if (!systemZoom || !layout) {
      if (!systemZoom) zoomHandledRef.current = null;
      return;
    }
    const key = `${systemZoom.systemId}|${systemZoom.phase}`;
    if (zoomHandledRef.current === key) return;
    const stage = stageRef.current;
    const glow = glowRef.current;
    if (!stage || !glow) return;
    stage.style.transformOrigin = `${layout.cx}px ${layout.cy}px`;
    Object.assign(glow.style, starGlowStyle(STAR_COL[system.starType] ?? '#fff4e8', system.starColor, `${layout.cx}px`, `${layout.cy}px`));
    if (systemZoom.phase === 'arriving') {
      zoomHandledRef.current = key;
      stage.animate(
        [
          { transform: `scale(${STAGE_START_SCALE})`, opacity: 0 },
          { opacity: 1, offset: 0.35 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: ARRIVE_MS, easing: 'cubic-bezier(.15,.7,.2,1)' },
      );
      const fade = glow.animate(
        [{ opacity: GLOW_PEAK, transform: `scale(${GLOW_PEAK_SCALE})` }, { opacity: 0, transform: 'scale(0.6)' }],
        { duration: ARRIVE_MS * 0.55, easing: 'ease-out', fill: 'forwards' },
      );
      fade.onfinish = () => setSystemZoom(null);
      return;
    }
    if (systemZoom.phase === 'leaving') {
      zoomHandledRef.current = key;
      const systemId = systemZoom.systemId;
      stage.animate(
        [{ transform: 'scale(1)', opacity: 1 }, { transform: `scale(${STAGE_START_SCALE})`, opacity: 0 }],
        { duration: LEAVE_MS, easing: 'cubic-bezier(.6,0,.9,.5)', fill: 'forwards' },
      );
      const brighten = glow.animate(
        [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: GLOW_PEAK, transform: `scale(${GLOW_PEAK_SCALE})` }],
        { duration: LEAVE_MS, easing: 'ease-in', fill: 'forwards' },
      );
      brighten.onfinish = () => {
        navigate('starmap', { entityType: 'system', entityId: systemId });
        setSystemZoom({ systemId, phase: 'emerging' });
      };
    }
  }, [layout, navigate, setSystemZoom, system.starColor, system.starType, systemZoom]);

  const resetLeavePush = () => {
    const push = leavePush.current;
    if (push.timer !== null) window.clearTimeout(push.timer);
    push.timer = null;
    push.amount = 0;
    setLeaveFraction(0);
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (systemZoom) return;
    if (event.deltaY <= 0) {
      if (leavePush.current.amount > 0) resetLeavePush();
      return;
    }
    const push = leavePush.current;
    push.amount += Math.min(LEAVE_PUSH_STEP_MAX, event.deltaY);
    if (push.timer !== null) window.clearTimeout(push.timer);
    if (push.amount >= LEAVE_PUSH_TOTAL) {
      resetLeavePush();
      leaveSystem(system.id);
      return;
    }
    setLeaveFraction(push.amount / LEAVE_PUSH_TOTAL);
    push.timer = window.setTimeout(resetLeavePush, LEAVE_PUSH_RESET_MS);
  };

  const planetCount = system.bodies.filter(body => body.type !== 'asteroid-belt' && body.type !== 'moon').length;
  const beltCount = system.bodies.filter(body => body.type === 'asteroid-belt').length;
  const browsing = system.id !== galaxy.currentSystemId;
  const currentName = browsing ? getSystemById(galaxy.seed, galaxy.currentSystemId).name : system.name;
  const warp = galaxy.warp;
  const warpTarget = warp ? getSystemById(galaxy.seed, warp.toSystemId).name : null;

  const header = (
    <div className="pointer-events-none absolute left-4 top-4 flex max-w-[calc(100%-2rem)] flex-col gap-1.5 sm:left-6 sm:top-5">
      <div className="pointer-events-auto">
        <button
          type="button"
          onClick={() => leaveSystem(system.id)}
          className="flex items-center gap-1.5 rounded-md border border-slate-500/30 bg-[rgba(0,0,8,0.7)] px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-cyan-100"
        >
          <span aria-hidden>◂</span> Galaxy
        </button>
      </div>
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">System · {system.regionName}</p>
      <h1 className="font-ui text-[26px] font-semibold leading-tight text-ink-strong sm:text-[30px]">{system.name}</h1>
      <p className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
        <span className="rounded-sm border px-1.5 py-px uppercase tracking-wider" style={{ color: secColor(system.security), borderColor: `${secColor(system.security)}55` }}>{SECURITY_LABEL[system.security]}</span>
        <span>{system.starType}-type star</span>
        <span>·</span>
        <span>{planetCount} planet{planetCount === 1 ? '' : 's'}, {beltCount} belt{beltCount === 1 ? '' : 's'}</span>
      </p>
      {browsing && (
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 font-ui text-ui-xs text-amber-200">
          Your corp is in {currentName}.
          <ActionButton size="sm" tone="ghost" onClick={() => { setSelection(null); setPanelState('system', { viewingSystemId: galaxy.currentSystemId, selectedBodyId: null }); }}>
            Go to {currentName}
          </ActionButton>
        </div>
      )}
      {warp && warpTarget && (
        <p className="font-ui text-ui-xs text-cyan-200">Warping to {warpTarget} · <span className="font-num">{formatCountdown(warpEtaSeconds(warp, now))}</span></p>
      )}
      {structures.canDeployPos && (
        <div className="pointer-events-auto">
          <ActionButton size="sm" onClick={() => deployPos(system.id)}>Anchor a POS core here</ActionButton>
        </div>
      )}
    </div>
  );

  const overlay = (
    <>
      {header}
      <div className={cx('absolute bottom-3 left-3 right-3 max-h-[55%] sm:bottom-6 sm:left-6 sm:right-auto sm:w-[360px] sm:max-h-[62%]', !selection && 'pointer-events-none')}>
        {selection ? (
          <SystemCard key={JSON.stringify(selection) + system.id} system={system} selection={selection} fleets={fleets} onClose={() => select(null)} />
        ) : (
          <p className="font-ui text-ui-xs text-ink-subtle">Pick a belt to send a mining wing, or a marker to see what it is.</p>
        )}
      </div>
    </>
  );

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden bg-[#000008]" onWheel={onWheel}>
      {layout && (
        <>
          <SystemBackdrop layout={layout} />
          <div ref={stageRef} className="absolute inset-0">
            <SystemScene
              system={system}
              layout={layout}
              markers={markers}
              selection={selection}
              beltNotes={beltNotes}
              onSelect={select}
            />
          </div>
          <div ref={glowRef} aria-hidden className="pointer-events-none absolute z-30 opacity-0" />
          {overlay}
          {leaveFraction > 0 && <ZoomThroughHint fraction={leaveFraction} text="Keep zooming out to return to the galaxy" />}
        </>
      )}
    </div>
  );
}

/** <summary>The System scene: one system seen at an angle, with a card for whatever is picked.</summary> */
export function SystemView() {
  const hasGalaxy = useGameStore(s => !!s.state.galaxy);
  if (!hasGalaxy) return <div className="flex h-full items-center justify-center font-ui text-ui-sm text-ink-subtle">Loading system…</div>;
  return <SystemViewInner />;
}
