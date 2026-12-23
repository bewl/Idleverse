import { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { warpEtaSeconds } from '@/game/galaxy/travel.logic';
import { ActionButton, ArtPicture, cx, formatCountdown, useNow } from '@/ui/primitives';
import { starKindLabel } from '@/game/galaxy/starProfile';
import { SECURITY_LABEL } from '@/ui/inspector/inspectorData';
import { selectionKey, type SystemSelection } from '@/ui/scene/system/chartModel';
import { SystemChart, type SystemChartHandle } from '@/ui/scene/system/SystemChart';
import { systemSeenFrom } from '@/game/selectors/systemLanes';
import { useSystemChart, type ChartRow } from '@/ui/scene/system/useSystemChart';
import { SystemCard } from '@/ui/scene/system/SystemCard';
import { secColor } from '@/ui/scene/galaxy/galaxyMap.model';

const LEAVE_MS = 550;
const ZOOM_STEP = 0.75;

function ChartList({ rows, quietRows, selected, hovered, onSelect, onHover }: {
  rows: ChartRow[];
  quietRows: ChartRow[];
  selected: string | null;
  hovered: string | null;
  onSelect: (selection: SystemSelection) => void;
  onHover: (key: string | null) => void;
}) {
  const row = (entry: ChartRow, quiet: boolean) => (
    <li key={entry.key} className={quiet ? 'sr-only focus-within:not-sr-only' : undefined}>
      <button
        type="button"
        aria-pressed={selected === entry.key}
        onClick={() => onSelect(entry.selection)}
        onMouseEnter={() => onHover(entry.key)}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover(entry.key)}
        onBlur={() => onHover(null)}
        className={cx('flex min-h-[32px] w-full items-center gap-2.5 rounded-lg px-2 py-1 text-left font-ui text-ui-sm transition-colors', selected === entry.key ? 'bg-slate-400/20' : hovered === entry.key ? 'bg-slate-400/10' : 'hover:bg-slate-400/10')}
      >
        {entry.art ? <ArtPicture art={entry.art} width={44} height={34} /> : <span aria-hidden className="mx-[18px] h-2 w-2 shrink-0 rounded-full" style={{ background: entry.color }} />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium text-ink-strong">{entry.name}</span>
          {entry.note && <span className="font-ui text-ui-xs text-ink-subtle">{entry.note}</span>}
        </span>
      </button>
    </li>
  );
  return (
    <nav aria-label="In this system" data-chart-cover className="pointer-events-auto absolute right-4 top-4 hidden max-h-[calc(100%-7rem)] w-[232px] flex-col overflow-y-auto rounded-xl border border-slate-500/25 bg-[rgba(7,10,20,0.86)] p-1.5 md:flex">
      <p className="px-2 pb-1 pt-1 font-ui text-ui-sm font-semibold text-ink-strong">In this system</p>
      <ul className="flex flex-col">
        {rows.map(entry => row(entry, false))}
        {quietRows.map(entry => row(entry, true))}
      </ul>
    </nav>
  );
}

function SystemViewInner() {
  const state = useGameStore(s => s.state);
  const deployPos = useGameStore(s => s.deployPOS);
  const galaxy = state.galaxy!;
  const saved = useUiStore(s => s.panelStates.system);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const crossTo = useUiStore(s => s.crossTo);
  const navigate = useUiStore(s => s.navigate);
  const systemZoom = useUiStore(s => s.systemZoom);
  const openSystemId = useUiStore(s => s.openSystemId);
  const active = useUiStore(s => s.scenePanel === 'system');
  const leaveSystem = useUiStore(s => s.leaveSystem);
  const chartRef = useRef<SystemChartHandle>(null);
  const now = useNow();
  const [hovered, setHovered] = useState<string | null>(null);

  const systemId = active ? saved.viewingSystemId ?? galaxy.currentSystemId : openSystemId ?? galaxy.currentSystemId;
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

  useEffect(() => {
    if (active) return;
    setSelection(null);
    setHovered(null);
  }, [active]);

  const select = (next: SystemSelection | null) => {
    setSelection(next);
    setPanelState('system', { selectedBodyId: next?.kind === 'body' ? next.id : null });
  };

  const system = useMemo(() => getSystemById(galaxy.seed, systemId), [galaxy.seed, systemId]);
  const view = useSystemChart(state, system, now);
  const { structures, fleets } = view;
  const selected = selection ? selectionKey(selection) : null;

  const pickedId = selection?.kind === 'gate' ? selection.id : null;
  const cardSystems = pickedId && !view.neighbours.some(entry => entry.id === pickedId) ? [systemSeenFrom(galaxy, system, getSystemById(galaxy.seed, pickedId))] : view.neighbours;

  const openSystem = (nextId: string) => {
    setSelection(null);
    setHovered(null);
    setPanelState('system', { viewingSystemId: nextId, selectedBodyId: null });
  };

  useEffect(() => {
    if (active && systemZoom?.phase === 'leaving') chartRef.current?.depart(LEAVE_MS);
  }, [active, systemZoom]);

  const crossOut = (asked: boolean) => {
    const wanted = useUiStore.getState().systemZoom?.systemId ?? system.id;
    crossTo('starmap', system.id);
    if (asked && wanted !== system.id) navigate('starmap', { entityType: 'system', entityId: wanted });
  };

  const planetCount = system.bodies.filter(body => body.type !== 'asteroid-belt' && body.type !== 'moon').length;
  const beltCount = system.bodies.filter(body => body.type === 'asteroid-belt').length;
  const browsing = system.id !== galaxy.currentSystemId;
  const currentName = browsing ? getSystemById(galaxy.seed, galaxy.currentSystemId).name : system.name;
  const warp = galaxy.warp;
  const warpTarget = warp ? getSystemById(galaxy.seed, warp.toSystemId).name : null;

  const header = (
    <div data-chart-cover className="pointer-events-none absolute left-4 top-4 flex w-fit max-w-[calc(100%-2rem)] flex-col gap-1.5 sm:left-6 sm:top-5">
      <div className="pointer-events-auto">
        <button
          type="button"
          onClick={() => leaveSystem(system.id)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-500/30 bg-[rgba(0,0,8,0.7)] px-2.5 py-1.5 font-ui text-ui-xs font-medium text-slate-300 transition-colors hover:border-cyan-300/50 hover:text-cyan-100"
        >
          <span aria-hidden>◂</span> Galaxy
        </button>
      </div>
      <p className="font-ui text-ui-xs text-ink-muted">{system.regionName}</p>
      <h1 className="font-ui text-[26px] font-semibold leading-tight text-ink-strong sm:text-[30px]">{system.name}</h1>
      <p className="flex flex-wrap items-center gap-2 font-ui text-ui-xs text-ink-muted">
        <span className="rounded border px-1.5 py-px font-semibold" style={{ color: secColor(system.security), borderColor: `${secColor(system.security)}55` }}>{SECURITY_LABEL[system.security]}</span>
        <span>{starKindLabel(system.starType)}</span>
        <span>·</span>
        <span>{planetCount} planet{planetCount === 1 ? '' : 's'}, {beltCount} belt{beltCount === 1 ? '' : 's'}</span>
      </p>
      {browsing && (
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 font-ui text-ui-xs text-amber-200">
          Your corporation is in {currentName}.
          <ActionButton size="sm" tone="ghost" onClick={() => openSystem(galaxy.currentSystemId)}>
            Go to {currentName}
          </ActionButton>
        </div>
      )}
      {warp && warpTarget && (
        <p className="font-ui text-ui-xs text-cyan-200">Warping to {warpTarget} · <span className="font-num">{formatCountdown(warpEtaSeconds(warp, now))}</span></p>
      )}
      {structures.canDeployPos && (
        <div className="pointer-events-auto">
          <ActionButton size="sm" onClick={() => deployPos(system.id)}>Anchor an Outpost Core here</ActionButton>
        </div>
      )}
    </div>
  );

  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0">
        <SystemChart
          ref={chartRef}
          label={`Chart of ${system.name}: ${planetCount} planets, ${beltCount} belts, ${fleets.length} fleets and ${view.neighbours.length} lanes out`}
          chart={view.chart}
          system={system}
          systems={view.systems}
          known={galaxy}
          gates={view.gates}
          active={active}
          markers={view.markers}
          belts={view.belts}
          tradersAt={view.tradersAt}
          selected={selected}
          hovered={hovered}
          onSelect={select}
          onHover={setHovered}
          onCrossOut={crossOut}
        />
      </div>
      <div className={cx('pointer-events-none absolute inset-0 transition-[opacity,visibility] duration-200', !active && 'invisible opacity-0')}>
      {header}
      <ChartList rows={view.rows} quietRows={view.quietRows} selected={selected} hovered={hovered} onSelect={select} onHover={setHovered} />
      <div data-chart-cover className={cx('absolute bottom-3 left-3 right-3 max-h-[55%] sm:bottom-6 sm:left-6 sm:right-auto sm:max-h-[62%]', selection && 'pointer-events-auto sm:w-[360px]')}>
        {selection ? (
          <SystemCard key={selected + system.id} system={system} selection={selection} fleets={fleets} neighbours={cardSystems} onOpenSystem={openSystem} onClose={() => select(null)} />
        ) : (
          <p className="font-ui text-ui-xs text-ink-subtle">Pick a belt to send a mining wing, or a marker to see what it is.</p>
        )}
      </div>
      <div data-chart-cover className="pointer-events-auto absolute bottom-6 right-4 hidden items-center gap-2 sm:flex">
        <span className="pr-1 font-ui text-ui-xs text-ink-subtle">Drag to turn, Shift+drag to move, scroll to zoom</span>
        <ActionButton size="sm" aria-label="Zoom out" onClick={() => chartRef.current?.zoom(1 / ZOOM_STEP)}>−</ActionButton>
        <ActionButton size="sm" aria-label="Zoom in" onClick={() => chartRef.current?.zoom(ZOOM_STEP)}>+</ActionButton>
        <ActionButton size="sm" onClick={() => chartRef.current?.reset()}>Reset view</ActionButton>
      </div>
      </div>
    </div>
  );
}

/** <summary>The System scene: a chart of one system that turns and zooms like the galaxy map and is one continuous zoom with it, with a card for whatever is picked.</summary> */
export function SystemView() {
  const hasGalaxy = useGameStore(s => !!s.state.galaxy);
  if (!hasGalaxy) return <div className="flex h-full items-center justify-center font-ui text-ui-sm text-ink-subtle">Loading system…</div>;
  return <SystemViewInner />;
}
