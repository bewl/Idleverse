import { SPACE_NAME, SPACE_SHORT } from '@/game/words';
import { useState, useCallback, useMemo, type ReactNode } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { getAliveNpcGroupsInSystem } from '@/game/systems/combat/combat.logic';
import { GameDropdown, type DropdownOption } from '@/ui/components/GameDropdown';
import { systemDistance, systemSector } from '@/game/galaxy/galaxy.gen';
import { formatEta, calcFleetLegDuration, calcWarpDuration } from '@/game/galaxy/travel.logic';
import { getFleetTransitWarpMultiplier } from '@/game/systems/fleet/fleet.logic';
import { unitsToLy } from '@/game/galaxy/route.logic';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import type { StarSystem } from '@/types/galaxy.types';
import type { ShipInstance, PlayerFleet } from '@/types/game.types';
import type { RouteSecurityFilter } from '@/types/faction.types';
import { OPERATION_LABEL, OPERATION_ORDER, type SystemOperations } from '@/game/selectors/operations';
import { OPERATION_COLOR, OPERATION_GLYPH } from '@/ui/scene/galaxy/operationsView';
import { starConfigurationLabel } from '@/game/galaxy/starProfile';
import { DEFAULT_JUMP_RANGE_LY, MAX_JUMP_RANGE_LY, MapFilters, ActiveRoute, RouteDispatchFeedback, DestinationSortMode, DestinationSecurityFilter, DestinationThreatFilter, secColor, secLabel, starTypeGlyph, STAR_COL } from '@/ui/scene/galaxy/galaxyMap.model';
import { systemById } from '@/game/galaxy/jumpGraph';
import { UNCHARTED_SYSTEM_NAME } from '@/game/galaxy/charted';


const JUMP_DEPTH_CHOICES = [1, 2, 3, 4, 5];

type LegendLine = { color: string; label: string; dashed?: boolean; diamond?: boolean };

const LEGEND_LINES: Array<{ title: string; lines: LegendLine[] }> = [
  {
    title: 'Borders',
    lines: [
      { color: '#22d3ee', label: 'Gate: one of only 1–2 ways across', diamond: true },
      { color: 'rgba(250,204,21,0.8)', label: 'Corridor: jump across along here' },
    ],
  },
  {
    title: 'Routes',
    lines: [
      { color: '#22d3ee', label: 'Jumps from the selected system', dashed: true },
      { color: '#34d399', label: 'Trade route, paying well' },
      { color: '#fbbf24', label: 'Trade route, thin margin' },
      { color: '#fb7185', label: 'Trade route, losing money' },
      { color: '#94a3b8', label: 'Trade route, paused', dashed: true },
    ],
  },
];

function LegendSwatch({ line }: { line: LegendLine }) {
  return (
    <svg width={18} height={8} viewBox="0 0 18 8" style={{ flexShrink: 0 }} aria-hidden="true">
      <line x1={1} y1={4} x2={17} y2={4} stroke={line.color} strokeWidth={1.6} strokeLinecap="round" strokeDasharray={line.dashed ? '3 3' : undefined} />
      {line.diamond && <path d="M9 1 L12 4 L9 7 L6 4 Z" fill={line.color} />}
    </svg>
  );
}

export function FilterPanel({
  filters,
  onChange,
  layout = 'rail',
  jumpRangeLY,
  onJumpRangeChange,
  fleetJumpRangeLY,
  jumpDepth,
  onJumpDepthChange,
}: {
  filters: MapFilters;
  onChange: (f: MapFilters) => void;
  layout?: 'rail' | 'sheet';
  jumpRangeLY?: number;
  onJumpRangeChange?: (ly: number) => void;
  fleetJumpRangeLY?: number;
  jumpDepth?: number;
  onJumpDepthChange?: (jumps: number) => void;
}) {
  function toggle(key: keyof MapFilters) {
    onChange({ ...filters, [key]: !filters[key] });
  }

  const inSheet = layout === 'sheet';

  const checkBtn = (active: boolean, color: string): React.CSSProperties => ({
    width: 12, height: 12, borderRadius: 2, flexShrink: 0,
    border: `1px solid ${active ? color : '#334155'}`,
    background: active ? `${color}30` : 'transparent',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  });

  const checkInner = (active: boolean, color: string): React.CSSProperties => ({
    width: 6, height: 6, borderRadius: 1, background: active ? color : 'transparent',
  });

  const rows: Array<{ key: keyof MapFilters; label: string; color: string }> = [
    { key: 'highsec',       label: SPACE_NAME.highsec, color: '#4ade80' },
    { key: 'lowsec',        label: SPACE_NAME.lowsec, color: '#fb923c' },
    { key: 'nullsec',       label: SPACE_NAME.nullsec, color: '#f87171' },
    { key: 'showLabels',    label: 'Show Labels',    color: '#cbd5e1' },
    { key: 'showRegions',   label: 'Show Regions',   color: '#22d3ee' },
    { key: 'showTerritories', label: 'Show Territories', color: '#a78bfa' },
    { key: 'onlyVisited',   label: 'Only Visited',   color: '#22d3ee' },
    { key: 'onlyWithBelts', label: 'Has Ore Belts',  color: '#4ade80' },
    { key: 'hasNullOres',   label: 'Dark Space Ores', color: '#22d3ee' },
    { key: 'showOperations', label: 'Show Operations', color: '#fde68a' },
    { key: 'showMarketEvents', label: 'Show Market Events', color: '#fb923c' },
    { key: 'showConvoys', label: 'Show NPC Trade', color: '#a5b4fc' },
    { key: 'onlyOperations', label: 'Only My Systems', color: '#fde68a' },
  ];

  const sections: Array<{ title: string; keys: Array<keyof MapFilters> }> = [
    { title: 'Security Zone', keys: ['highsec', 'lowsec', 'nullsec'] },
    { title: 'Display',       keys: ['showLabels', 'showRegions', 'showTerritories'] },
    { title: 'Discovery',     keys: ['onlyVisited'] },
    { title: 'Resources',     keys: ['onlyWithBelts', 'hasNullOres'] },
    { title: 'Your Operations', keys: ['showOperations', 'onlyOperations'] },
    { title: 'Market', keys: ['showMarketEvents', 'showConvoys'] },
  ];

  return (
    <div style={{
      width: inSheet ? '100%' : 168,
      borderRight: inSheet ? 'none' : '1px solid rgba(22,30,52,0.8)',
      background: inSheet ? 'transparent' : 'rgba(3,5,16,0.95)', overflowY: 'auto',
      display: 'flex', flexDirection: 'column', flexShrink: 0,
      paddingBottom: inSheet ? 12 : 0,
    }}>
      <div style={{
        padding: inSheet ? '10px 14px 8px' : '7px 12px', borderBottom: '1px solid rgba(22,30,52,0.6)',
        fontSize: 8, fontWeight: 700, color: '#334155', letterSpacing: '0.12em', textTransform: 'uppercase',
      }}>
        MAP FILTERS
      </div>

      {sections.map(section => (
        <div key={section.title} style={{ padding: inSheet ? '10px 14px' : '7px 12px', borderBottom: '1px solid rgba(22,30,52,0.35)' }}>
          <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 5 }}>
            {section.title}
          </div>
          {section.keys.map(key => {
            const row = rows.find(r => r.key === key)!;
            return (
              <label key={key} className="starmap-filter-row" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: inSheet ? '4px 0' : undefined }}>
                <span className="starmap-filter-check" style={checkBtn(filters[key] as boolean, row.color)} onClick={() => toggle(key)}>
                  <span style={checkInner(filters[key] as boolean, row.color)} />
                </span>
                <span style={{ fontSize: inSheet ? 11 : 10, color: (filters[key] as boolean) ? row.color : '#475569' }}>
                  {row.label}
                </span>
              </label>
            );
          })}
        </div>
      ))}

      {jumpRangeLY !== undefined && onJumpRangeChange && (
        <div style={{ padding: inSheet ? '10px 14px' : '7px 12px', borderBottom: '1px solid rgba(22,30,52,0.35)' }}>
          <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 5, display: 'flex', justifyContent: 'space-between' }}>
            <span>Jump Lines</span>
            <span style={{ color: '#94a3b8', fontFamily: 'monospace', letterSpacing: 0, opacity: filters.showJumpLines ? 1 : 0.45 }}>{jumpRangeLY} LY</span>
          </div>
          <label className="starmap-filter-row" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: inSheet ? '4px 0' : undefined }}>
            <span className="starmap-filter-check" style={checkBtn(filters.showJumpLines, '#22d3ee')} onClick={() => toggle('showJumpLines')}>
              <span style={checkInner(filters.showJumpLines, '#22d3ee')} />
            </span>
            <span style={{ fontSize: inSheet ? 11 : 10, color: filters.showJumpLines ? '#22d3ee' : '#475569' }}>
              Show Jump Lines
            </span>
          </label>
          <div style={{ marginTop: 6, opacity: filters.showJumpLines ? 1 : 0.45 }}>
          <input
            type="range"
            min={5}
            max={MAX_JUMP_RANGE_LY}
            step={1}
            value={jumpRangeLY}
            aria-label="Jump range in light-years"
            onChange={e => onJumpRangeChange(parseInt(e.target.value, 10))}
            style={{ width: '100%', accentColor: '#22d3ee', cursor: 'pointer' }}
          />
          {jumpDepth !== undefined && onJumpDepthChange && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>Jumps out</div>
              <div role="group" aria-label="Jumps out from the selected system" style={{ display: 'flex', gap: 4 }}>
                {JUMP_DEPTH_CHOICES.map(jumps => (
                  <button
                    key={jumps}
                    type="button"
                    aria-pressed={jumpDepth === jumps}
                    onClick={() => onJumpDepthChange(jumps)}
                    style={{
                      flex: 1, padding: '3px 0', borderRadius: 4, cursor: 'pointer', fontFamily: 'monospace', fontSize: inSheet ? 11 : 10,
                      color: jumpDepth === jumps ? '#22d3ee' : '#64748b',
                      border: `1px solid ${jumpDepth === jumps ? 'rgba(34,211,238,0.55)' : 'rgba(51,65,85,0.6)'}`,
                      background: jumpDepth === jumps ? 'rgba(34,211,238,0.12)' : 'transparent',
                    }}
                  >
                    {jumps}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div style={{ fontSize: inSheet ? 10 : 9, color: '#475569', lineHeight: 1.4, marginTop: 5 }}>
            Select a system to see where these jumps reach. Routes use the same range.
          </div>
          {fleetJumpRangeLY !== undefined && fleetJumpRangeLY !== jumpRangeLY && (
            <button
              type="button"
              onClick={() => onJumpRangeChange(fleetJumpRangeLY)}
              style={{ marginTop: 5, fontSize: inSheet ? 10 : 9, color: '#22d3ee', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
            >
              Use your best ship's range ({fleetJumpRangeLY} LY)
            </button>
          )}
          </div>
        </div>
      )}

      <div style={{ padding: inSheet ? '10px 14px' : '7px 12px' }}>
        <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>
          Legend
        </div>
        {[
          { dot: '#22d3ee', label: 'Jump range / route' },
          { dot: '#fbbf24', label: 'Selected system' },
          { dot: '#4ade80', label: SPACE_NAME.highsec },
          { dot: '#fb923c', label: SPACE_NAME.lowsec },
          { dot: '#f87171', label: SPACE_NAME.nullsec },
          { dot: '#22d3ee', label: '◉ Rare ores', small: true },
          ...OPERATION_ORDER.map(kind => ({ dot: OPERATION_COLOR[kind], label: `${OPERATION_GLYPH[kind]} ${OPERATION_LABEL[kind]}`, small: false })),
        ].map((l, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
            <span style={{ width: l.small ? 5 : 7, height: l.small ? 5 : 7, borderRadius: '50%', background: l.dot, flexShrink: 0, opacity: l.small ? 0.6 : 1 }} />
            <span style={{ fontSize: inSheet ? 10 : 9, color: '#64748b' }}>{l.label}</span>
          </div>
        ))}
        {LEGEND_LINES.map(group => (
          <div key={group.title} style={{ marginTop: 8 }}>
            <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>{group.title}</div>
            {group.lines.map(line => (
              <div key={line.label} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                <LegendSwatch line={line} />
                <span style={{ fontSize: inSheet ? 10 : 9, color: '#64748b', lineHeight: 1.3 }}>{line.label}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── System Intel Panel ───────────────────────────────────────────────────────

export function RoutePlanner({
  allSystems, visitedSystems, currentSystemId,
  routeFrom, routeTo, jumpRangeLY, routeFilter, activeRoute, routeComputed,
  onSetFrom, onSetTo, onSetJumpRange, onSetFilter, onComputeRoute, onClearRoute,
  fleetJumpRangeLY, playerFleets, fleetShips, routeFleetId, onSetFleet, onDispatch, dispatchFeedback,
}: {
  allSystems: StarSystem[]; visitedSystems: Record<string, boolean>;
  currentSystemId: string; routeFrom: string | null; routeTo: string | null;
  jumpRangeLY: number; routeFilter: RouteSecurityFilter; activeRoute: ActiveRoute | null; routeComputed: boolean;
  onSetFrom: (id: string) => void; onSetTo: (id: string) => void;
  onSetJumpRange: (ly: number) => void; onSetFilter: (f: RouteSecurityFilter) => void;
  onComputeRoute: () => void; onClearRoute: () => void;
  /** Effective jump range derived from fleet's best hull. */
  fleetJumpRangeLY: number;
  playerFleets: PlayerFleet[];
  fleetShips: ShipInstance[];
  routeFleetId: string | null;
  onSetFleet: (id: string | null) => void;
  onDispatch: (fleetId: string) => boolean;
  dispatchFeedback: RouteDispatchFeedback | null;
}) {
  const gameState = useGameStore(s => s.state);
  const knownSystems = useMemo(
    () => allSystems.filter(s => visitedSystems[s.id]).sort((a, b) => a.name.localeCompare(b.name)),
    [allSystems, visitedSystems],
  );
  const [destinationSort, setDestinationSort] = useState<DestinationSortMode>('distance-asc');
  const [destinationSecurity, setDestinationSecurity] = useState<DestinationSecurityFilter>('all');
  const [destinationThreat, setDestinationThreat] = useState<DestinationThreatFilter>('all');
  const [destinationVisitedOnly, setDestinationVisitedOnly] = useState(false);
  const [destinationReachableOnly, setDestinationReachableOnly] = useState(false);
  const [destinationStationsOnly, setDestinationStationsOnly] = useState(false);
  const [destinationBeltsOnly, setDestinationBeltsOnly] = useState(false);
  const [destinationSameRegionOnly, setDestinationSameRegionOnly] = useState(false);

  const selStyle: React.CSSProperties = {
    width: '100%', padding: '7px 8px', fontSize: 9,
    background: 'rgba(6,9,20,0.8)', color: '#94a3b8',
    border: '1px solid rgba(30,40,60,0.8)', borderRadius: 6,
  };

  const ROUTE_FLEET_COLORS = ['#a78bfa', '#fb923c', '#34d399', '#f472b6', '#60a5fa'];
  const selectedFleet = routeFleetId ? (playerFleets.find(f => f.id === routeFleetId) ?? null) : null;
  const selectedFleetColor = selectedFleet
    ? ROUTE_FLEET_COLORS[playerFleets.indexOf(selectedFleet) % ROUTE_FLEET_COLORS.length]
    : null;
  const routeOriginSystem = useMemo(
    () => systemById(allSystems, routeFrom) ?? systemById(allSystems, currentSystemId) ?? null,
    [allSystems, currentSystemId, routeFrom],
  );
  const selectedFleetRange = useMemo(() => {
    if (!selectedFleet) return fleetJumpRangeLY;
    const ships = fleetShips.filter(s => selectedFleet.shipIds.includes(s.id));
    let maxBonus = 0;
    for (const ship of ships) {
      const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
      if (hull && hull.warpSpeedBonus > maxBonus) maxBonus = hull.warpSpeedBonus;
    }
    return Math.round(DEFAULT_JUMP_RANGE_LY + maxBonus * 100);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFleet?.id, fleetShips]);

  const FILTER_OPTIONS: Array<{ value: RouteSecurityFilter; label: string; color: string; title: string }> = [
    { value: 'shortest',   label: 'Shortest',   color: '#22d3ee', title: 'Fewest jumps, through any space' },
    { value: 'avoid-null', label: 'Avoid Dark',   color: '#fb923c', title: 'Avoids Dark space on the way' },
    { value: 'avoid-low',  label: 'Lit only',    color: '#4ade80', title: 'Lit lanes only' },
    { value: 'safest',     label: 'Safest',     color: '#a78bfa', title: 'Safest route: Dim and Dark space only where no Lit lane goes' },
  ];
  const fleetOptions = useMemo<DropdownOption[]>(() => (
    playerFleets.map(fleet => {
      const system = systemById(allSystems, fleet.currentSystemId);
      const inTransit = !!fleet.fleetOrder;
      const tone: DropdownOption['tone'] = inTransit ? 'amber' : 'cyan';
      return {
        value: fleet.id,
        label: fleet.name,
        description: system ? `Origin ${system.name}` : 'Unknown origin',
        meta: inTransit ? 'IN TRANSIT' : 'READY',
        group: inTransit ? 'In Transit' : 'Ready',
        tone,
        badges: system ? [{ label: secLabel(system.security), color: secColor(system.security) }] : undefined,
        keywords: [fleet.name, system?.name ?? '', system?.security ?? ''],
      };
    })
  ), [allSystems, playerFleets]);
  const originOptions = useMemo<DropdownOption[]>(() => {
    const currentSystem = systemById(allSystems, currentSystemId);
    const known = knownSystems.filter(s => s.id !== currentSystemId).map(system => {
      const tone: DropdownOption['tone'] = system.security === 'highsec' ? 'emerald' : system.security === 'lowsec' ? 'amber' : 'rose';
      return {
        value: system.id,
        label: system.name,
        description: `${secLabel(system.security)} origin`,
        group: secLabel(system.security),
        tone,
        badges: [{ label: system.starType, color: '#94a3b8' }],
        keywords: [system.name, system.security, system.starType],
      };
    });
    return currentSystem
      ? [{
          value: currentSystem.id,
          label: currentSystem.name,
          description: 'Current location',
          group: 'Current',
          tone: 'cyan',
          badges: [{ label: secLabel(currentSystem.security), color: secColor(currentSystem.security) }],
          keywords: [currentSystem.name, currentSystem.security, 'current'],
        }, ...known]
      : known;
  }, [allSystems, currentSystemId, knownSystems]);
  const destinationIntel = useMemo(() => {
    const originSector = routeOriginSystem ? systemSector(routeOriginSystem) : null;
    return allSystems.map(system => {
      const isVisited = !!visitedSystems[system.id];
      const beltCount = system.bodies.filter(body => body.type === 'asteroid-belt').length;
      const threatCount = isVisited ? getAliveNpcGroupsInSystem(gameState, system.id).length : 0;
      const distanceLy = routeOriginSystem ? unitsToLy(systemDistance(routeOriginSystem, system)) : 0;
      const directReachable = routeOriginSystem !== null && system.id !== routeOriginSystem.id && distanceLy <= jumpRangeLY;
      const sameRegion = routeOriginSystem !== null && system.regionName === routeOriginSystem.regionName;
      const sameSector = originSector ? (() => {
        const destinationSector = systemSector(system);
        return destinationSector.gx === originSector.gx && destinationSector.gy === originSector.gy;
      })() : false;

      return {
        system,
        isVisited,
        beltCount,
        threatCount,
        distanceLy,
        directReachable,
        sameRegion,
        sameSector,
      };
    });
  }, [allSystems, gameState, jumpRangeLY, routeOriginSystem, visitedSystems]);

  const destinationOptions = useMemo<DropdownOption[]>(() => {
    const filtered = destinationIntel.filter(({ system, isVisited, beltCount, threatCount, directReachable, sameRegion }) => {
      if (routeOriginSystem && system.id === routeOriginSystem.id) return false;
      if (destinationSecurity !== 'all' && system.security !== destinationSecurity) return false;
      if (destinationVisitedOnly && !isVisited) return false;
      if (destinationReachableOnly && !directReachable) return false;
      if (destinationStationsOnly && !system.stationId) return false;
      if (destinationBeltsOnly && beltCount === 0) return false;
      if (destinationSameRegionOnly && !sameRegion) return false;
      if (destinationThreat === 'quiet' && threatCount > 0) return false;
      if (destinationThreat === 'hostile' && threatCount === 0) return false;
      return true;
    });

    filtered.sort((left, right) => {
      if (destinationSort === 'distance-asc') {
        const distanceDelta = left.distanceLy - right.distanceLy;
        if (Math.abs(distanceDelta) > 0.01) return distanceDelta;
        return left.system.name.localeCompare(right.system.name);
      }
      if (destinationSort === 'security') {
        const securityRank = { highsec: 0, lowsec: 1, nullsec: 2 } as const;
        const securityDelta = securityRank[left.system.security] - securityRank[right.system.security];
        if (securityDelta !== 0) return securityDelta;
        return left.system.name.localeCompare(right.system.name);
      }
      if (destinationSort === 'belts') {
        if (right.beltCount !== left.beltCount) return right.beltCount - left.beltCount;
        return left.distanceLy - right.distanceLy;
      }
      if (destinationSort === 'threat') {
        if (right.threatCount !== left.threatCount) return right.threatCount - left.threatCount;
        return left.distanceLy - right.distanceLy;
      }
      return left.system.name.localeCompare(right.system.name);
    });

    const mapped: DropdownOption[] = filtered.map(({ system, isVisited, beltCount, threatCount, distanceLy, directReachable, sameRegion, sameSector }) => {
      const tone: DropdownOption['tone'] = !isVisited
        ? 'slate'
        : system.security === 'highsec'
          ? 'emerald'
          : system.security === 'lowsec'
            ? 'amber'
            : 'rose';
      const badges = [
        { label: secLabel(system.security), color: secColor(system.security) },
        { label: `${distanceLy.toFixed(1)} LY`, color: '#67e8f9' },
        { label: system.starType, color: '#94a3b8' },
      ];
      if (beltCount > 0) badges.push({ label: `${beltCount} Belts`, color: '#fb923c' });
      if (system.stationId) badges.push({ label: 'Station', color: '#a78bfa' });
      if (threatCount > 0) badges.push({ label: `${threatCount} Threat`, color: '#f87171' });
      if (directReachable) badges.push({ label: 'Direct', color: '#34d399' });

      return {
        value: system.id,
        label: `${isVisited ? '' : '? '}${system.name}`,
        description: [
          isVisited ? secLabel(system.security) : 'Unvisited',
          sameRegion ? 'same region' : sameSector ? 'same sector' : system.regionName,
        ].join(' · '),
        meta: [
          `${distanceLy.toFixed(1)} LY`,
          directReachable ? 'direct jump' : 'multi-hop',
        ].join(' · '),
        group: isVisited ? secLabel(system.security) : 'Unvisited',
        tone,
        badges,
        keywords: [
          system.name,
          system.security,
          system.starType,
          system.regionName,
          isVisited ? 'visited' : 'unvisited',
          directReachable ? 'reachable direct' : 'multi hop',
          system.stationId ? 'station' : 'no station',
          beltCount > 0 ? 'belts mining' : 'no belts',
          threatCount > 0 ? 'hostile threat pirates' : 'quiet safe',
          sameRegion ? 'same region' : '',
          sameSector ? 'same sector' : '',
        ].filter(Boolean),
      };
    });

    if (routeTo && !mapped.some(option => option.value === routeTo)) {
      const selected = destinationIntel.find(entry => entry.system.id === routeTo);
      if (selected) {
        mapped.unshift({
          value: selected.system.id,
          label: `${selected.isVisited ? '' : '? '}${selected.system.name}`,
          description: 'Currently selected destination · hidden by active filters',
          meta: `${selected.distanceLy.toFixed(1)} LY`,
          group: 'Selected',
          tone: (selected.isVisited ? 'cyan' : 'slate') as DropdownOption['tone'],
          badges: [{ label: 'Selected', color: '#22d3ee' }],
          keywords: [selected.system.name, 'selected'],
        });
      }
    }

    return mapped;
  }, [
    destinationBeltsOnly,
    destinationIntel,
    destinationReachableOnly,
    destinationSameRegionOnly,
    destinationSecurity,
    destinationSort,
    destinationStationsOnly,
    destinationThreat,
    destinationVisitedOnly,
    routeOriginSystem,
    routeTo,
  ]);
  const selectedDestinationOption = useMemo(
    () => destinationOptions.find(option => option.value === routeTo) ?? null,
    [destinationOptions, routeTo],
  );
  const destinationFilterCount = [
    destinationSecurity !== 'all',
    destinationThreat !== 'all',
    destinationVisitedOnly,
    destinationReachableOnly,
    destinationStationsOnly,
    destinationBeltsOnly,
    destinationSameRegionOnly,
  ].filter(Boolean).length;
  const destinationMenuHeader = useMemo(() => {
    const toggleChipStyle = (active: boolean, color: string): React.CSSProperties => ({
      padding: '4px 8px',
      borderRadius: 999,
      border: `1px solid ${active ? `${color}55` : 'rgba(51,65,85,0.65)'}`,
      background: active ? `${color}14` : 'rgba(15,23,42,0.72)',
      color: active ? color : '#94a3b8',
      fontSize: 8,
      fontWeight: 600,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      cursor: 'pointer',
    });

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 8, color: '#64748b', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Destination Filters</span>
          <span style={{ fontSize: 8, color: destinationFilterCount > 0 ? '#67e8f9' : '#475569', fontFamily: 'JetBrains Mono, monospace' }}>
            {destinationOptions.length} matches · {destinationFilterCount > 0 ? `${destinationFilterCount} active` : 'broad scan'}
          </span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            { value: 'distance-asc', label: 'Nearest', color: '#22d3ee' },
            { value: 'name', label: 'A-Z', color: '#94a3b8' },
            { value: 'security', label: 'Security', color: '#34d399' },
            { value: 'belts', label: 'Belts', color: '#fb923c' },
            { value: 'threat', label: 'Threat', color: '#f87171' },
          ].map(chip => (
            <button
              key={chip.value}
              type="button"
              onClick={() => setDestinationSort(chip.value as DestinationSortMode)}
              style={toggleChipStyle(destinationSort === chip.value, chip.color)}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            { value: 'all', label: 'Any', color: '#22d3ee' },
            { value: 'highsec', label: SPACE_SHORT.highsec, color: '#34d399' },
            { value: 'lowsec', label: SPACE_SHORT.lowsec, color: '#fb923c' },
            { value: 'nullsec', label: SPACE_SHORT.nullsec, color: '#f87171' },
          ].map(chip => (
            <button
              key={chip.value}
              type="button"
              onClick={() => setDestinationSecurity(chip.value as DestinationSecurityFilter)}
              style={toggleChipStyle(destinationSecurity === chip.value, chip.color)}
            >
              {chip.label}
            </button>
          ))}
          {[
            { value: 'all', label: 'Any Threat', color: '#22d3ee' },
            { value: 'quiet', label: 'Quiet', color: '#34d399' },
            { value: 'hostile', label: 'Hostile', color: '#f87171' },
          ].map(chip => (
            <button
              key={chip.value}
              type="button"
              onClick={() => setDestinationThreat(chip.value as DestinationThreatFilter)}
              style={toggleChipStyle(destinationThreat === chip.value, chip.color)}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[
            { label: 'Visited', active: destinationVisitedOnly, onClick: () => setDestinationVisitedOnly(value => !value), color: '#22d3ee' },
            { label: 'Direct', active: destinationReachableOnly, onClick: () => setDestinationReachableOnly(value => !value), color: '#34d399' },
            { label: 'Stations', active: destinationStationsOnly, onClick: () => setDestinationStationsOnly(value => !value), color: '#a78bfa' },
            { label: 'Belts', active: destinationBeltsOnly, onClick: () => setDestinationBeltsOnly(value => !value), color: '#fb923c' },
            { label: 'Same Region', active: destinationSameRegionOnly, onClick: () => setDestinationSameRegionOnly(value => !value), color: '#67e8f9' },
          ].map(chip => (
            <button
              key={chip.label}
              type="button"
              onClick={chip.onClick}
              style={toggleChipStyle(chip.active, chip.color)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    );
  }, [
    destinationBeltsOnly,
    destinationFilterCount,
    destinationOptions.length,
    destinationReachableOnly,
    destinationSameRegionOnly,
    destinationSecurity,
    destinationSort,
    destinationStationsOnly,
    destinationThreat,
    destinationVisitedOnly,
  ]);

  const renderDestinationDetail = useCallback((option: DropdownOption | null) => {
    if (!option) {
      return <div style={{ fontSize: 10, color: '#64748b' }}>Hover a destination to inspect travel, risk, and mining intel.</div>;
    }
    const intel = destinationIntel.find(entry => entry.system.id === option.value);
    if (!intel) {
      return <div style={{ fontSize: 10, color: '#64748b' }}>Destination intel unavailable.</div>;
    }

    const { system, isVisited, distanceLy, directReachable, beltCount, threatCount, sameRegion, sameSector } = intel;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, color: '#e2e8f0' }}>{system.name}</div>
          <div style={{ marginTop: 2, fontSize: 9, color: '#64748b' }}>{system.regionName}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
          <div style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(51,65,85,0.7)', background: 'rgba(15,23,42,0.62)' }}>
            <div style={{ fontSize: 8, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Distance</div>
            <div style={{ marginTop: 2, fontSize: 11, color: '#67e8f9', fontFamily: 'JetBrains Mono, monospace' }}>{distanceLy.toFixed(1)} LY</div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(51,65,85,0.7)', background: 'rgba(15,23,42,0.62)' }}>
            <div style={{ fontSize: 8, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Security</div>
            <div style={{ marginTop: 2, fontSize: 11, color: secColor(system.security) }}>{secLabel(system.security)}</div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(51,65,85,0.7)', background: 'rgba(15,23,42,0.62)' }}>
            <div style={{ fontSize: 8, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Travel</div>
            <div style={{ marginTop: 2, fontSize: 11, color: directReachable ? '#34d399' : '#fbbf24' }}>{directReachable ? 'Direct jump' : 'Route solve needed'}</div>
          </div>
          <div style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(51,65,85,0.7)', background: 'rgba(15,23,42,0.62)' }}>
            <div style={{ fontSize: 8, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Threats</div>
            <div style={{ marginTop: 2, fontSize: 11, color: threatCount > 0 ? '#f87171' : '#94a3b8' }}>{threatCount > 0 ? `${threatCount} active` : 'Quiet'}</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span style={{ fontSize: 8, padding: '2px 6px', borderRadius: 999, border: '1px solid rgba(51,65,85,0.7)', color: '#94a3b8', background: 'rgba(15,23,42,0.62)' }}>{isVisited ? 'Visited' : 'Unvisited'}</span>
          <span style={{ fontSize: 8, padding: '2px 6px', borderRadius: 999, border: '1px solid rgba(51,65,85,0.7)', color: beltCount > 0 ? '#fb923c' : '#94a3b8', background: 'rgba(15,23,42,0.62)' }}>{beltCount > 0 ? `${beltCount} asteroid belts` : 'No belts'}</span>
          <span style={{ fontSize: 8, padding: '2px 6px', borderRadius: 999, border: '1px solid rgba(51,65,85,0.7)', color: system.stationId ? '#a78bfa' : '#94a3b8', background: 'rgba(15,23,42,0.62)' }}>{system.stationId ? 'Station' : 'No station'}</span>
          <span style={{ fontSize: 8, padding: '2px 6px', borderRadius: 999, border: '1px solid rgba(51,65,85,0.7)', color: sameRegion || sameSector ? '#22d3ee' : '#94a3b8', background: 'rgba(15,23,42,0.62)' }}>{sameRegion ? 'Same region' : sameSector ? 'Same sector' : 'Remote destination'}</span>
        </div>
      </div>
    );
  }, [destinationIntel]);

  // Compute security breakdown for active route
  const secCount = activeRoute ? {
    highsec: activeRoute.legSecurity.filter(s => s === 'highsec').length,
    lowsec:  activeRoute.legSecurity.filter(s => s === 'lowsec').length,
    nullsec: activeRoute.legSecurity.filter(s => s === 'nullsec').length,
  } : null;
  const estimatedTravelSeconds = useMemo(() => {
    if (!activeRoute) return 0;
    const routeWarpMultiplier = selectedFleet
      ? getFleetTransitWarpMultiplier(gameState, selectedFleet.shipIds, selectedFleet)
      : 1;
    let total = 0;
    for (let index = 0; index < activeRoute.path.length - 1; index += 1) {
      const from = systemById(allSystems, activeRoute.path[index]);
      const to = systemById(allSystems, activeRoute.path[index + 1]);
      if (!from || !to) continue;
      total += selectedFleet
        ? calcFleetLegDuration(gameState, from, to, routeWarpMultiplier)
        : calcWarpDuration(gameState, from, to);
    }
    return total;
  }, [activeRoute, allSystems, gameState, selectedFleet]);
  const averageJumpSeconds = activeRoute && activeRoute.hops > 0 ? estimatedTravelSeconds / activeRoute.hops : 0;
  const routeExposure = secCount
    ? secCount.nullsec > 0
      ? 'High exposure'
      : secCount.lowsec > 0
        ? 'Moderate exposure'
        : 'Low exposure'
    : 'Unknown';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 2 }}>
        Route Planner
      </div>

      {/* Fleet selector */}
      <div>
        <div style={{ fontSize: 8, color: '#475569', marginBottom: 3 }}>Fleet (as origin)</div>
        <GameDropdown
          value={routeFleetId ?? ''}
          onChange={nextValue => onSetFleet(nextValue || null)}
          options={fleetOptions}
          placeholder="Select fleet..."
          emptyOptionLabel="Manual origin"
          emptyOptionDescription="Do not bind the route to a fleet yet"
          searchPlaceholder="Search fleets or staging systems..."
          size="compact"
          menuWidth={320}
          buttonStyle={selStyle}
        />
      </div>

      <div>
        <div style={{ fontSize: 8, color: '#475569', marginBottom: 3 }}>Origin</div>
        {selectedFleet ? (
          <div style={{
            padding: '4px 8px', fontSize: 9, borderRadius: 3,
            border: `1px solid ${selectedFleetColor}40`,
            background: `${selectedFleetColor}12`,
            color: selectedFleetColor ?? '#94a3b8',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            <span style={{ fontSize: 10 }}>▶</span>
            <span style={{ fontWeight: 600 }}>{selectedFleet.name}</span>
            <span style={{ color: '#64748b', fontSize: 8 }}>
              @ {systemById(allSystems, selectedFleet.currentSystemId)?.name ?? '?'}
            </span>
          </div>
        ) : (
          <GameDropdown
            value={routeFrom ?? ''}
            onChange={onSetFrom}
            options={originOptions}
            placeholder="Select origin..."
            emptyOptionLabel="No origin selected"
            emptyOptionDescription="Pick a manual starting system"
            searchPlaceholder="Search visited origin systems..."
            size="compact"
            menuWidth={320}
            buttonStyle={selStyle}
          />
        )}
      </div>

      <div>
        <div style={{ fontSize: 8, color: '#475569', marginBottom: 3 }}>Destination</div>
        <GameDropdown
          value={routeTo ?? ''}
          onChange={onSetTo}
          options={destinationOptions}
          placeholder="Select destination..."
          emptyOptionLabel="No destination selected"
          emptyOptionDescription="Pick a target system to solve a route"
          searchPlaceholder="Search all known and unknown systems..."
          size="compact"
          menuWidth={420}
          menuHeader={destinationMenuHeader}
          renderDetail={renderDestinationDetail}
          detailTitle={selectedDestinationOption?.label ? `${selectedDestinationOption.label} intel` : 'Destination intel'}
          detailEmpty="Hover a destination to inspect it before selecting."
          detailPlacement="bottom"
          buttonStyle={selStyle}
        />
        <div style={{ fontSize: 7, color: '#334155', marginTop: 4, lineHeight: 1.45 }}>
          Tip: sort by distance, narrow by security or threat profile, then click a system on the map at any time to set it as the destination.
        </div>
      </div>

      <div>
        <div style={{ fontSize: 8, color: '#475569', marginBottom: 3, display: 'flex', justifyContent: 'space-between' }}>
          <span>Jump Range: <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{jumpRangeLY} LY</span></span>
          <span style={{ color: selectedFleetRange <= jumpRangeLY ? '#4ade80' : '#fb923c', fontFamily: 'monospace', fontSize: 7 }}>
            {selectedFleet ? `${selectedFleet.name}:` : 'Fleet max:'} {selectedFleetRange} LY
          </span>
        </div>
        <div style={{ position: 'relative' }}>
          <input type="range" min={5} max={MAX_JUMP_RANGE_LY} step={1} value={jumpRangeLY}
            onChange={e => onSetJumpRange(parseInt(e.target.value, 10))}
            style={{ width: '100%', accentColor: '#22d3ee', cursor: 'pointer' }} />
          {/* Fleet cap marker */}
          <div style={{
            position: 'absolute', top: 0,
            left: `${((selectedFleetRange - 5) / 55) * 100}%`,
            width: 2, height: '100%',
            background: '#4ade80', opacity: 0.5, pointerEvents: 'none',
            transform: 'translateX(-50%)',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 8, color: '#334155' }}>
          <span>5 LY</span><span>60 LY</span>
        </div>
        {jumpRangeLY > selectedFleetRange && (
          <div style={{ fontSize: 8, color: '#fb923c', marginTop: 3 }}>
            ⚠ Exceeds fleet capability — route may be unreachable
          </div>
        )}
      </div>

      {/* Security filter */}
      <div>
        <div style={{ fontSize: 8, color: '#475569', marginBottom: 4 }}>Route Filter</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3 }}>
          {FILTER_OPTIONS.map(opt => (
            <button
              key={opt.value}
              onClick={() => onSetFilter(opt.value)}
              title={opt.title}
              style={{
                padding: '6px 5px', fontSize: 8, fontWeight: 700,
                border: `1px solid ${routeFilter === opt.value ? opt.color + '55' : 'rgba(30,40,60,0.6)'}`,
                borderRadius: 6, cursor: 'pointer',
                background: routeFilter === opt.value ? opt.color + '18' : 'rgba(6,9,20,0.4)',
                color: routeFilter === opt.value ? opt.color : '#334155',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 7, color: '#1e293b', marginTop: 3 }}>
          {FILTER_OPTIONS.find(o => o.value === routeFilter)?.title}
        </div>
        <div style={{ fontSize: 7, color: '#334155', marginTop: 3, lineHeight: 1.5 }}>
          Travel time is estimated hop-by-hop. Faster postures cut jumps, safer postures reduce exposure.
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4 }}>
        <button onClick={onComputeRoute} disabled={!routeFrom || !routeTo}
          className="legacy-panel-btn"
          style={{
            flex: 1, padding: '8px 10px', fontSize: 9, fontWeight: 700,
            '--legacy-border': 'rgba(34,211,238,0.3)',
            '--legacy-bg': routeFrom && routeTo ? 'rgba(8,51,68,0.4)' : 'rgba(6,9,20,0.2)',
            '--legacy-color': routeFrom && routeTo ? '#22d3ee' : '#334155',
            '--legacy-hover-border': 'rgba(103,232,249,0.52)',
            '--legacy-hover-bg': 'rgba(8,51,68,0.56)',
            '--legacy-hover-color': '#cffafe',
            '--legacy-hover-shadow': '0 0 12px rgba(34,211,238,0.18)',
          } as React.CSSProperties}
        >
          Find Route
        </button>
        {activeRoute && (
          <button onClick={onClearRoute} className="legacy-panel-btn" style={{ padding: '8px 10px', fontSize: 9, '--legacy-border': 'rgba(239,68,68,0.25)', '--legacy-bg': 'rgba(127,29,29,0.15)', '--legacy-color': '#f87171', '--legacy-hover-border': 'rgba(248,113,113,0.48)', '--legacy-hover-bg': 'rgba(127,29,29,0.3)', '--legacy-hover-color': '#fecaca', '--legacy-hover-shadow': '0 0 10px rgba(239,68,68,0.14)' } as React.CSSProperties}>
            Clear
          </button>
        )}
      </div>

      {activeRoute && (
        <div style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(34,211,238,0.2)', background: 'linear-gradient(180deg, rgba(8,51,68,0.22), rgba(4,6,18,0.88))' }}>
          <div style={{ fontSize: 9, color: '#22d3ee', fontWeight: 700, marginBottom: 8, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Route Summary</div>

          {/* Dispatch button */}
          {selectedFleet && (
            <button
              onClick={() => onDispatch(selectedFleet.id)}
              className="legacy-panel-btn"
              style={{
                width: '100%', padding: '8px 10px', fontSize: 9, fontWeight: 700,
                '--legacy-border': `${selectedFleetColor}55`,
                '--legacy-bg': `${selectedFleetColor}20`,
                '--legacy-color': selectedFleetColor ?? '#a78bfa',
                '--legacy-hover-border': `${selectedFleetColor}88`,
                '--legacy-hover-bg': `${selectedFleetColor}32`,
                '--legacy-hover-color': selectedFleetColor ?? '#c4b5fd',
                '--legacy-hover-shadow': `0 0 12px ${selectedFleetColor}22`,
                marginBottom: 8,
                letterSpacing: '0.06em',
              } as React.CSSProperties}
            >
              ▶ Dispatch {selectedFleet.name} →
            </button>
          )}
          {dispatchFeedback && (
            <div style={{
              marginBottom: 8,
              padding: '7px 8px',
              fontSize: 8,
              lineHeight: 1.5,
              borderRadius: 6,
              border: dispatchFeedback.tone === 'success'
                ? '1px solid rgba(74,222,128,0.22)'
                : '1px solid rgba(248,113,113,0.22)',
              background: dispatchFeedback.tone === 'success'
                ? 'rgba(20,83,45,0.18)'
                : 'rgba(127,29,29,0.18)',
              color: dispatchFeedback.tone === 'success' ? '#86efac' : '#fca5a5',
            }}>
              {dispatchFeedback.text}
            </div>
          )}

          {/* Summary stats */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginBottom: 8 }}>
            {[
              { l: 'Jumps',       v: activeRoute.hops },
              { l: 'Distance',    v: `${activeRoute.totalLy.toFixed(1)} LY` },
              { l: 'Sectors',     v: activeRoute.sectorPath.length },
              { l: 'Travel Time', v: formatEta(estimatedTravelSeconds) },
              { l: 'Avg / jump',  v: activeRoute.hops > 0 ? formatEta(averageJumpSeconds) : '0s' },
              { l: 'Exposure',    v: routeExposure },
            ].map(r => (
              <div key={r.l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9 }}>
                <span style={{ color: '#475569' }}>{r.l}</span>
                <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{r.v}</span>
              </div>
            ))}
          </div>

          {/* Security breakdown */}
          {secCount && (
            <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
              {secCount.highsec > 0 && (
                <div style={{ flex: 1, textAlign: 'center', padding: '2px 4px', borderRadius: 3, background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#4ade80' }}>{secCount.highsec}</div>
                  <div style={{ fontSize: 7, color: '#4ade8066' }}>LIT</div>
                </div>
              )}
              {secCount.lowsec > 0 && (
                <div style={{ flex: 1, textAlign: 'center', padding: '2px 4px', borderRadius: 3, background: 'rgba(251,146,60,0.08)', border: '1px solid rgba(251,146,60,0.25)' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#fb923c' }}>{secCount.lowsec}</div>
                  <div style={{ fontSize: 7, color: '#fb923c66' }}>DIM</div>
                </div>
              )}
              {secCount.nullsec > 0 && (
                <div style={{ flex: 1, textAlign: 'center', padding: '2px 4px', borderRadius: 3, background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.25)' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#f87171' }}>{secCount.nullsec}</div>
                  <div style={{ fontSize: 7, color: '#f8717166' }}>DARK</div>
                </div>
              )}
            </div>
          )}

          {/* Sector-by-sector breakdown */}
          <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 5 }}>
            Sector transit
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
            {activeRoute.sectorPath.map((sec, i) => {
              const sysInSector = activeRoute.path.filter(id => {
                const s = systemById(allSystems, id);
                if (!s) return false;
                const ss = systemSector(s);
                return ss.gx === sec.gx && ss.gy === sec.gy;
              });
              const jumpsHere = Math.max(0, sysInSector.length - 1);
              const isLast = i === activeRoute.sectorPath.length - 1;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <div style={{ width: 5, height: 5, borderRadius: '50%',
                    background: i === 0 ? '#22d3ee' : isLast ? '#fbbf24' : 'rgba(34,211,238,0.4)',
                    flexShrink: 0,
                  }} />
                  <span style={{ fontSize: 9, color: '#64748b', fontFamily: 'monospace', flex: 1 }}>
                    [{sec.gx},{sec.gy}]
                  </span>
                  {jumpsHere > 0 && (
                    <span style={{ fontSize: 8, color: '#334155', fontFamily: 'monospace' }}>
                      {jumpsHere} jump{jumpsHere !== 1 ? 's' : ''}
                    </span>
                  )}
                  {!isLast && (
                    <span style={{ fontSize: 7, color: '#1e293b' }}>→</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* System-level hop list */}
          <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
            Jump sequence
          </div>
          <div style={{ fontSize: 8, lineHeight: 1.8, maxHeight: 80, overflowY: 'auto' }}>
            {activeRoute.path.map((id, i) => {
              const s = systemById(allSystems, id);
              const sec = i > 0 ? activeRoute.legSecurity[i - 1] : undefined;
              const sc = sec === 'nullsec' ? '#f87171' : sec === 'lowsec' ? '#fb923c' : '#64748b';
              return (
                <span key={id}>
                  {i > 0 && <span style={{ color: '#1e293b', margin: '0 2px' }}>→</span>}
                  <span style={{ color: sc }}>{s?.name ?? id}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {routeComputed && !activeRoute && routeFrom && routeTo && (
        <div style={{ fontSize: 9, color: '#f87171' }}>
          No route found. Try increasing jump range or changing the route filter.
        </div>
      )}
    </div>
  );
}

export function StarSystemHoverCard({
  right,
  sys,
  currentSystem,
  visitedSystems,
  activeRoute,
  fleetShips,
  playerFleets,
  operations = null,
  eventBlock = null,
}: {
  right: string;
  sys: StarSystem;
  currentSystem: StarSystem;
  visitedSystems: Record<string, boolean>;
  activeRoute: ActiveRoute | null;
  fleetShips: ShipInstance[];
  playerFleets: PlayerFleet[];
  operations?: SystemOperations | null;
  eventBlock?: ReactNode;
}) {
  const gameState = useGameStore(s => s.state);
  const isVisited = !!visitedSystems[sys.id];
  const isCurrent = sys.id === currentSystem.id;
  const charted = isVisited || isCurrent;
  const starColor = STAR_COL[sys.starType] ?? '#fff4e8';
  const belts = sys.bodies.filter(body => body.type === 'asteroid-belt').length;
  const planets = sys.bodies.filter(body => body.type !== 'asteroid-belt' && body.type !== 'moon').length;
  const hasNullOres = sys.bodies.some(body => body.beltIds.some(id => id === 'belt-arkonite' || id === 'belt-crokitite'));
  const threatGroups = isVisited ? getAliveNpcGroupsInSystem(gameState, sys.id) : [];
  const fleetsHere = playerFleets.filter(fleet => fleet.currentSystemId === sys.id).length;
  const shipsHere = fleetShips.filter(ship => ship.systemId === sys.id).length;
  const routeHopIndex = activeRoute ? activeRoute.path.indexOf(sys.id) : -1;
  const distLY = unitsToLy(systemDistance(currentSystem, sys));
  const TRADE_MINERALS = ['ferrite','silite','vexirite','isorium','noxium','zyridium','megacite','voidsteel'];
  const tradeOpportunities = isVisited && !isCurrent
    ? TRADE_MINERALS
        .map(resourceId => ({
          resourceId,
          buyPrice: getLocalPrice(gameState, resourceId, currentSystem.id),
          sellPrice: getLocalPrice(gameState, resourceId, sys.id),
        }))
        .filter(opportunity => opportunity.buyPrice > 0 && opportunity.sellPrice > opportunity.buyPrice * 1.05)
        .sort((a, b) => (b.sellPrice / b.buyPrice) - (a.sellPrice / a.buyPrice))
        .slice(0, 2)
    : [];

  return (
    <div style={{
      position: 'absolute',
      right,
      bottom: 28,
      width: 260,
      maxHeight: 'calc(100% - 6rem)',
      pointerEvents: 'none',
      background: 'rgba(4,6,22,0.96)',
      border: `1px solid ${starColor}40`,
      borderRadius: 8,
      boxShadow: '0 18px 42px rgba(0,0,0,0.55)',
      overflow: 'hidden',
      zIndex: 12,
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '10px 12px 8px',
        borderBottom: '1px solid rgba(15,23,42,0.85)',
        background: 'linear-gradient(180deg, rgba(15,23,42,0.68), rgba(4,6,22,0.2))',
      }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 3 }}>
            {isCurrent ? 'You are here' : isVisited ? 'Visited system' : 'Uncharted'}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {charted ? sys.name : UNCHARTED_SYSTEM_NAME}
          </div>
        </div>
        {charted && <div style={{
          flexShrink: 0,
          fontSize: 9,
          padding: '2px 7px',
          borderRadius: 999,
          color: secColor(sys.security),
          border: `1px solid ${secColor(sys.security)}35`,
          background: `${secColor(sys.security)}14`,
        }}>
          {secLabel(sys.security)}
        </div>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px 12px' }}>
        <>
            {charted && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 9, color: '#94a3b8', border: '1px solid rgba(51,65,85,0.65)', borderRadius: 999, padding: '2px 7px', background: 'rgba(15,23,42,0.45)' }}>
                {starTypeGlyph(sys.starType)} {starConfigurationLabel(sys)}
              </span>
              {sys.factionId && (
                <span style={{ fontSize: 9, color: '#22d3ee', border: '1px solid rgba(34,211,238,0.25)', borderRadius: 999, padding: '2px 7px', background: 'rgba(8,51,68,0.18)' }}>
                  ⚑ {FACTION_DEFINITIONS[sys.factionId]?.name ?? sys.factionId}
                </span>
              )}
              {sys.stationId && (
                <span style={{ fontSize: 9, color: '#cbd5e1', border: '1px solid rgba(148,163,184,0.25)', borderRadius: 999, padding: '2px 7px', background: 'rgba(15,23,42,0.52)' }}>
                  ⬡ Station
                </span>
              )}
            </div>}

            {eventBlock}

            {operations && operations.entries.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '6px 8px', borderRadius: 6, background: 'rgba(15,23,42,0.6)', border: '1px solid rgba(51,65,85,0.5)' }}>
                <div style={{ fontSize: 8, color: '#64748b', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Your operations</div>
                {operations.entries.slice(0, 5).map(entry => (
                  <div key={`${entry.kind}|${entry.text}`} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 10, lineHeight: 1.35 }}>
                    <span style={{ color: OPERATION_COLOR[entry.kind], width: 12, textAlign: 'center', flexShrink: 0 }}>{OPERATION_GLYPH[entry.kind]}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ color: OPERATION_COLOR[entry.kind] }}>{OPERATION_LABEL[entry.kind]}</span>
                      <span style={{ color: '#94a3b8' }}> · {entry.text}</span>
                    </span>
                  </div>
                ))}
                {operations.entries.length > 5 && (
                  <div style={{ fontSize: 9, color: '#64748b' }}>and {operations.entries.length - 5} more</div>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 14px' }}>
              {(charted ? [
                ['Distance', `${distLY.toFixed(1)} LY`],
                ['Bodies', `${sys.bodies.length}`],
                ['Planets', `${planets}`],
                ['Belts', `${belts}`],
                ['Fleets', `${fleetsHere}`],
                ['Ships', `${shipsHere}`],
              ] : [
                ['Distance', `${distLY.toFixed(1)} LY`],
                ['Fleets', `${fleetsHere}`],
              ]).map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 9, color: '#475569' }}>{label}</span>
                  <span style={{ fontSize: 9, color: '#cbd5e1', fontFamily: 'monospace' }}>{value}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 8, color: '#64748b', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                {isCurrent ? 'Current location' : isVisited ? 'Visited' : 'Send a fleet to chart it'}
              </span>
              {charted && hasNullOres && (
                <span style={{ fontSize: 8, color: '#22d3ee', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  Dark space ore
                </span>
              )}
              {routeHopIndex >= 0 && (
                <span style={{ fontSize: 8, color: '#fbbf24', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  Route Hop {routeHopIndex + 1}
                </span>
              )}
            </div>

            {(threatGroups.length > 0 || tradeOpportunities.length > 0) && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>
                    Threats
                  </div>
                  {threatGroups.length > 0 ? threatGroups.slice(0, 2).map(group => (
                    <div key={group.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 9, marginBottom: 3 }}>
                      <span style={{ color: '#fca5a5', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group.name}</span>
                      <span style={{ color: '#7f1d1d', fontFamily: 'monospace', flexShrink: 0 }}>STR {group.strength}</span>
                    </div>
                  )) : (
                    <div style={{ fontSize: 9, color: '#475569' }}>No active contacts</div>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: 8, color: '#334155', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 4 }}>
                    Trade
                  </div>
                  {tradeOpportunities.length > 0 ? tradeOpportunities.map(opportunity => (
                    <div key={opportunity.resourceId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 9, marginBottom: 3 }}>
                      <span style={{ color: '#94a3b8' }}>{RESOURCE_REGISTRY[opportunity.resourceId]?.name ?? opportunity.resourceId}</span>
                      <span style={{ color: '#4ade80', fontFamily: 'monospace', flexShrink: 0 }}>
                        +{((opportunity.sellPrice / opportunity.buyPrice - 1) * 100).toFixed(0)}%
                      </span>
                    </div>
                  )) : (
                    <div style={{ fontSize: 9, color: '#475569' }}>No strong spread</div>
                  )}
                </div>
              </div>
            )}

            <div style={{ fontSize: 8, color: '#64748b', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {charted ? 'Click to inspect · double-click to fly in' : 'Right-click to send a fleet or plan a route'}
            </div>
        </>
      </div>
    </div>
  );
}
