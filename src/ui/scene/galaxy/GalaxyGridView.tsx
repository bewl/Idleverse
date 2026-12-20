import { useRef, useCallback, useEffect, forwardRef, useImperativeHandle } from 'react';
import { GALAXY_WIDTH_LY } from '@/game/galaxy/galaxy.gen';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import type { StarSystem, GalacticSector, WarpState } from '@/types/galaxy.types';
import type { SystemSecurity } from '@/types/galaxy.types';
import type { ShipInstance, PlayerFleet } from '@/types/game.types';
import { Z_SLICE_HALF_THICKNESS, MAP_TRANSIT_REDRAW_MS, MAP_WARP_REDRAW_MS, MapFilters, ActiveRoute, HoverPreview, OverlayMode, clamp01, clamp, boundsOverlap, makeSystemFilter, STAR_COL, BG_STARS_3D, NEBULAS_3D, BG_COLS_3D, CAM3_DEFAULT, sysToWorld, buildCam3, GalaxyGridHandle } from '@/ui/scene/galaxy/galaxyMap.model';

export function ScaleBar({ pxPerUnit, baseLY = 25 }: { pxPerUnit: number; baseLY?: number }) {
  const candidates = [5, 10, 15, 20, 25, 50];
  let chosenLY = baseLY;
  for (const c of candidates) {
    const px = (c / GALAXY_WIDTH_LY) * pxPerUnit;
    if (px >= 40 && px <= 180) { chosenLY = c; break; }
  }
  const barPx = (chosenLY / GALAXY_WIDTH_LY) * pxPerUnit;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ position: 'relative', height: 12 }}>
        <div style={{ position: 'absolute', bottom: 0, left: 0, width: barPx, height: 2, background: '#475569' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, width: 1, height: 6, background: '#475569' }} />
        <div style={{ position: 'absolute', bottom: 0, left: barPx - 1, width: 1, height: 6, background: '#475569' }} />
      </div>
      <span style={{ fontSize: 9, color: '#475569', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
        {chosenLY} LY
      </span>
    </div>
  );
}

// ─── 3D Galaxy Star Map ───────────────────────────────────────────────────────
//
// Elite Dangerous-style orbit camera with perspective projection.
// Controls: left-drag orbit · shift+drag / middle-drag pan · scroll zoom · dbl reset
//
// Coordinate mapping — game [0,1] → world LY:
//   worldX = (sys.x - 0.5) * G3_XZ      (galaxy-plane horizontal)
//   worldY = (sys.z - 0.5) * G3_Y       (galactic elevation, thin disc)
//   worldZ = (sys.y - 0.5) * G3_XZ      (galaxy-plane depth)

export const GalaxyGridView = forwardRef<GalaxyGridHandle, {
  allSystems:         StarSystem[];
  systemById:         Map<string, StarSystem>;
  sectors:            GalacticSector[];
  currentSystemId:    string;
  visitedSystems:     Record<string, boolean>;
  zSlice:             number;
  filters:            MapFilters;
  searchQuery:        string;
  onSystemClick:      (id: string) => void;
  selectedId:         string | null;
  reachable:          Set<string>;
  jumpRangeLY:        number;
  overlay:            OverlayMode;
  fleetShips:         ShipInstance[];
  playerFleets:       PlayerFleet[];
  activeRoute:        ActiveRoute | null;
  warpState:          WarpState | null;
  warpFromSystem:     StarSystem | null;
  warpToSystem:       StarSystem | null;
  onHoverChange?:     (hover: HoverPreview | null) => void;
}>(function GalaxyGridView({
  allSystems,
  systemById,
  sectors: _sectors,
  currentSystemId,
  visitedSystems,
  zSlice,
  filters,
  searchQuery,
  onSystemClick,
  selectedId,
  reachable,
  jumpRangeLY,
  overlay,
  fleetShips,
  playerFleets,
  activeRoute,
  warpState,
  warpFromSystem,
  warpToSystem,
  onHoverChange,
}, ref) {
  void _sectors;
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cam        = useRef({ ...CAM3_DEFAULT });
  const camAnim    = useRef<{ from: typeof CAM3_DEFAULT; to: typeof CAM3_DEFAULT; startTime: number; duration: number } | null>(null);
  const drag       = useRef({ active: false, btn: 0, sx: 0, sy: 0, moved: false });
  const pointerGesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    moved: boolean;
    lastTapPointerId: number | null;
    lastCenter: { x: number; y: number } | null;
    lastDistance: number | null;
  }>({
    pointers: new Map(),
    moved: false,
    lastTapPointerId: null,
    lastCenter: null,
    lastDistance: null,
  });
  const hovId      = useRef<string | null>(null);
  const mousePos   = useRef<{ x: number; y: number } | null>(null);
  const rafId      = useRef(0);
  const redrawTimeoutId = useRef<number | null>(null);
  const projCache  = useRef<Array<{ id: string; sx: number; sy: number }>>([]);
  const hoverPreviewRef = useRef<HoverPreview | null>(null);
  const scheduleRedrawRef = useRef<(delayMs?: number) => void>(() => undefined);

  // Props ref — lets the RAF callback always see latest values without re-creating draw
  const propsRef = useRef({
    allSystems, systemById, currentSystemId, visitedSystems, zSlice,
    filters, searchQuery, selectedId, reachable, jumpRangeLY,
    overlay, fleetShips, playerFleets, activeRoute,
    warpState, warpFromSystem, warpToSystem, onHoverChange,
  });
  propsRef.current = {
    allSystems, systemById, currentSystemId, visitedSystems, zSlice,
    filters, searchQuery, selectedId, reachable, jumpRangeLY,
    overlay, fleetShips, playerFleets, activeRoute,
    warpState, warpFromSystem, warpToSystem, onHoverChange,
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let nextDrawDelayMs: number | null = null;

    const requestNextDraw = (delayMs = 0) => {
      if (nextDrawDelayMs === null) {
        nextDrawDelayMs = delayMs;
        return;
      }
      nextDrawDelayMs = Math.min(nextDrawDelayMs, delayMs);
    };

    // Camera fly-to animation (smooth cubic ease-out lerp)
    const anim = camAnim.current;
    if (anim) {
      const t = Math.min(1, (performance.now() - anim.startTime) / anim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      cam.current = {
        theta: anim.from.theta + (anim.to.theta - anim.from.theta) * ease,
        phi:   anim.from.phi   + (anim.to.phi   - anim.from.phi)   * ease,
        dist:  anim.from.dist  + (anim.to.dist  - anim.from.dist)  * ease,
        tx:    anim.from.tx    + (anim.to.tx    - anim.from.tx)    * ease,
        ty:    anim.from.ty    + (anim.to.ty    - anim.from.ty)    * ease,
        tz:    anim.from.tz    + (anim.to.tz    - anim.from.tz)    * ease,
      };
      if (t < 1) requestNextDraw(0);
      else { cam.current = { ...anim.to }; camAnim.current = null; }
    }

    const dpr = window.devicePixelRatio || 1;
    const W   = canvas.width  / dpr;
    const H   = canvas.height / dpr;
    const {
      allSystems, systemById, currentSystemId, visitedSystems, zSlice,
      filters, searchQuery, selectedId, reachable, jumpRangeLY,
      overlay, fleetShips, playerFleets, activeRoute,
      warpState, warpFromSystem, warpToSystem, onHoverChange,
    } = propsRef.current;

    ctx.save();
    ctx.scale(dpr, dpr);

    // ── 1. Background ──────────────────────────────────────────────────────
    ctx.fillStyle = '#000008';
    ctx.fillRect(0, 0, W, H);

    const c = cam.current;
    const { project } = buildCam3(
      c.theta, c.phi, c.dist, c.tx, c.ty, c.tz, W, H,
    );

    // ── 2. Nebula blobs (3D world positions projected) ─────────────────────
    for (const neb of NEBULAS_3D) {
      const p = project(neb.wx, neb.wy, neb.wz);
      if (!p) continue;
      const sr = neb.r * p.scale;
      if (sr < 3 || p.sx + sr < 0 || p.sx - sr > W || p.sy + sr < 0 || p.sy - sr > H) continue;
      const [r, g, b] = neb.rgb;
      const grd = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, sr);
      grd.addColorStop(0,    `rgba(${r},${g},${b},${neb.a.toFixed(3)})`);
      grd.addColorStop(0.55, `rgba(${r},${g},${b},${(neb.a * 0.28).toFixed(3)})`);
      grd.addColorStop(1,    `rgba(${r},${g},${b},0)`);
      ctx.beginPath(); ctx.arc(p.sx, p.sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = grd; ctx.fill();
    }

    // ── 3. Procedural background stars (sorted far→near) ──────────────────
    const bgProj: Array<{ sx: number; sy: number; r: number; a: number; ci: number; depth: number }> = [];
    for (const s of BG_STARS_3D) {
      const p = project(s.wx, s.wy, s.wz);
      if (!p || p.sx < -4 || p.sx > W + 4 || p.sy < -4 || p.sy > H + 4) continue;
      bgProj.push({ sx: p.sx, sy: p.sy, r: s.r, a: s.a, ci: s.ci, depth: p.depth });
    }
    bgProj.sort((a, b) => b.depth - a.depth);
    for (const s of bgProj) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle   = BG_COLS_3D[s.ci];
      ctx.beginPath(); ctx.arc(s.sx, s.sy, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ── 4. Game star systems ───────────────────────────────────────────────
    const filterFn   = makeSystemFilter(filters, searchQuery, visitedSystems);
    const fleetBySys = new Map<string, number>();
    for (const ship of fleetShips) {
      fleetBySys.set(ship.systemId, (fleetBySys.get(ship.systemId) ?? 0) + 1);
    }
    const routeSet = new Set(activeRoute?.path ?? []);

    interface SysEntry { sys: StarSystem; sx: number; sy: number; depth: number; scale: number; }
    const entries: SysEntry[] = [];
    const newProjCache: Array<{ id: string; sx: number; sy: number }> = [];

    for (const sys of allSystems) {
      if (!filterFn(sys)) continue;
      const [wx, wy, wz] = sysToWorld(sys);
      const p = project(wx, wy, wz);
      if (!p || p.sx < -80 || p.sx > W + 80 || p.sy < -80 || p.sy > H + 80) continue;
      entries.push({ sys, sx: p.sx, sy: p.sy, depth: p.depth, scale: p.scale });
      newProjCache.push({ id: sys.id, sx: p.sx, sy: p.sy });
    }
    projCache.current = newProjCache;
    entries.sort((a, b) => b.depth - a.depth);  // far → near, near renders on top

    // ── 4b. Fleet order route lines ────────────────────────────────────────
    // Each ship's planned autonomous route is a faint dashed polyline; the
    // destination system gets a glowing ring in the matching colour.
    {
      const ORDER_COLOURS = ['#a78bfa', '#fb923c', '#34d399', '#f472b6', '#60a5fa', '#fbbf24'];
      fleetShips.forEach((ship, ci) => {
        if (!ship.fleetOrder || ship.fleetOrder.route.length < 2) return;
        const route = ship.fleetOrder.route;
        const oc = ORDER_COLOURS[ci % ORDER_COLOURS.length];
        ctx.save();
        ctx.strokeStyle = oc + '88';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        for (let i = 0; i < route.length - 1; i++) {
          const sa = systemById.get(route[i]);
          const sb = systemById.get(route[i + 1]);
          if (!sa || !sb) continue;
          const pa = project(...sysToWorld(sa));
          const pb = project(...sysToWorld(sb));
          if (!pa || !pb) continue;
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        }
        // Destination ring
        const destSys = systemById.get(ship.fleetOrder.destinationSystemId);
        if (destSys) {
          const pd = project(...sysToWorld(destSys));
          if (pd) {
            ctx.setLineDash([]);
            ctx.strokeStyle = oc; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 8, 0, Math.PI * 2); ctx.stroke();
          }
        }
        ctx.restore();
      });
    }

    // ── 4a. Jump lanes — drawn behind stars, visible when zoomed in ────────
    // Guard: only when few enough systems are on screen AND stars are large enough
    // to make the lanes meaningful (avoids clutter when galaxy-wide view).
    if (entries.length < 350 && entries.some(e => e.scale > 2.0)) {
      const rangeUnits = jumpRangeLY / GALAXY_WIDTH_LY;
      // Highlight lanes that are part of the active route
      const routeLaneSet = new Set<string>();
      if (activeRoute) {
        for (let i = 0; i < activeRoute.path.length - 1; i++) {
          const a = activeRoute.path[i], b = activeRoute.path[i + 1];
          routeLaneSet.add(`${a}|${b}`); routeLaneSet.add(`${b}|${a}`);
        }
      }
      ctx.save();
      ctx.setLineDash([3, 4]);
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i], b = entries[j];
          const dx = a.sys.x - b.sys.x, dz = a.sys.y - b.sys.y;
          if (Math.sqrt(dx * dx + dz * dz) > rangeUnits) continue;
          const onRoute = routeLaneSet.has(`${a.sys.id}|${b.sys.id}`);
          const lit = reachable.has(a.sys.id) || reachable.has(b.sys.id);
          ctx.lineWidth = onRoute ? 1.4 : 0.7;
          ctx.strokeStyle = onRoute ? 'rgba(34,211,238,0.45)'
            : lit ? 'rgba(34,211,238,0.18)' : 'rgba(30,58,92,0.28)';
          ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
        }
      }
      ctx.setLineDash([]); ctx.restore();
    }

    const labelZoomFade = clamp01((720 - c.dist) / 420);
    const declutterStrength = clamp01((c.dist - 320) / 220);
    const drawnLabelBounds: Array<{ left: number; top: number; right: number; bottom: number }> = [];

    for (const { sys, sx, sy, scale } of entries) {
      const isVisited  = !!visitedSystems[sys.id];
      const isHovered  = hovId.current === sys.id;
      const isSelected = sys.id === selectedId;
      const isCurrent  = sys.id === currentSystemId;
      const isOnRoute  = routeSet.has(sys.id);
      const inZSlice  = Math.abs(sys.z - zSlice) <= Z_SLICE_HALF_THICKNESS;
      const fleetN    = fleetBySys.get(sys.id) ?? 0;
      const col       = STAR_COL[sys.starType] ?? '#fff4e8';

      // Unvisited = very dim; out-of-z-slice = moderately dimmed
      const masterAlpha = (isVisited ? 1.0 : 0.18) * (inZSlice || isCurrent ? 1.0 : 0.40);

      ctx.save();
      ctx.globalAlpha = masterAlpha;

      const baseR = Math.max(1.2, Math.min(7.5, scale * 0.07 + 1.4));
      const glowR = baseR * 3.8;

      // Faction overlay: tint star glow with faction color when in faction mode
      const factionCol = (overlay === 'faction' && sys.factionId)
        ? FACTION_DEFINITIONS[sys.factionId]?.color ?? col
        : col;
      const starDisplayCol = overlay === 'faction' ? factionCol : col;

      // Glow halo
      if (glowR >= 3) {
        const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, glowR);
        grd.addColorStop(0,    starDisplayCol + 'cc');
        grd.addColorStop(0.35, starDisplayCol + '55');
        grd.addColorStop(1,    starDisplayCol + '00');
        ctx.beginPath(); ctx.arc(sx, sy, glowR, 0, Math.PI * 2);
        ctx.fillStyle = grd; ctx.fill();
      }

      // Route ring
      if (isOnRoute) {
        ctx.globalAlpha = masterAlpha * 0.9;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 5, 0, Math.PI * 2);
        ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 1.2; ctx.stroke();
      }

      // Current location double-ring
      if (isCurrent) {
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 9, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251,191,36,0.32)'; ctx.lineWidth = 3; ctx.stroke();
      }

      // Selected system ring (distinct from current)
      if (isSelected && !isCurrent) {
        ctx.globalAlpha = masterAlpha;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 10, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 15, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251,191,36,0.14)'; ctx.lineWidth = 2; ctx.stroke();
      }

      // Hover ring
      if (isHovered) {
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 6, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.stroke();
      }

      // Core star dot + bright highlight
      ctx.globalAlpha = masterAlpha;
      ctx.beginPath(); ctx.arc(sx, sy, baseR, 0, Math.PI * 2);
      ctx.fillStyle = starDisplayCol; ctx.fill();
      ctx.globalAlpha = masterAlpha * 0.65;
      ctx.beginPath(); ctx.arc(sx, sy, baseR * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();

      // Station icon — small diamond below star for systems with a dockable station
      if (sys.stationId && isVisited && scale > 1.2) {
        const stCol = sys.factionId ? (FACTION_DEFINITIONS[sys.factionId]?.color ?? '#94a3b8') : '#94a3b8';
        ctx.globalAlpha = masterAlpha * 0.85;
        ctx.fillStyle = stCol;
        const iconSize = Math.max(2, baseR * 0.65);
        const ix = sx, iy = sy + baseR + iconSize + 2;
        ctx.save();
        ctx.translate(ix, iy); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-iconSize / 2, -iconSize / 2, iconSize, iconSize);
        ctx.restore();
      }

      // Security ring (coloured band when visited + in slice + zoomed close)
      if (isVisited && inZSlice && scale > 1.8) {
        const rc = overlay === 'faction' && sys.factionId
          ? FACTION_DEFINITIONS[sys.factionId]?.color ?? '#94a3b8'
          : sys.security === 'highsec' ? '#4ade80'
          : sys.security === 'lowsec'  ? '#fb923c' : '#f87171';
        ctx.globalAlpha = masterAlpha * 0.55;
        ctx.beginPath(); ctx.arc(sx, sy, baseR + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = rc; ctx.lineWidth = 1; ctx.stroke();
      }

      // Resource overlay: belt dots
      if (overlay === 'resource' && isVisited) {
        const belts = sys.bodies.filter(b => b.type === 'asteroid-belt').length;
        for (let bi = 0; bi < Math.min(belts, 5); bi++) {
          ctx.globalAlpha = masterAlpha * 0.80;
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(sx + baseR + 3 + bi * 3.5, sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Fleet badge
      if (fleetN > 0 && scale > 1.5) {
        ctx.globalAlpha = 1;
        const bx = sx + baseR + 2, by = sy - 10, bw = 16, bh = 10;
        ctx.fillStyle = 'rgba(34,211,238,0.15)';
        ctx.strokeStyle = 'rgba(34,211,238,0.5)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.font = '7px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`${fleetN}▲`, bx + 2, by + bh / 2);
      }

      // System label — default-on for every visible system, with stronger treatment for active context.
      if (filters.showLabels) {
        const isCriticalLabel = isSelected || isCurrent || isHovered || isOnRoute;
        const labelPriority = isSelected ? 1
          : isCurrent ? 0.96
          : isHovered ? 0.93
          : isOnRoute ? 0.84
          : isVisited ? 0.6
          : 0.52;
        const depthFade = clamp01((scale - 1.05) / 2.6);
        const labelVisibility = isCriticalLabel
          ? 1
          : (inZSlice || isCurrent ? 0.92 : 0.62);
        const declutterAlphaPenalty = isCriticalLabel ? 1 : 1 - declutterStrength * 0.22;
        const labelAlpha = labelVisibility * declutterAlphaPenalty * (isCriticalLabel
          ? Math.max(0.76, depthFade * 0.8 + labelZoomFade * 0.45) * labelPriority
          : Math.max(0.56, depthFade * 0.62 + labelZoomFade * 0.22) * labelPriority);
        const showSecondary = isCriticalLabel || (isVisited && scale > 6.4 && labelZoomFade > 0.58);

        if (labelAlpha > 0.08) {
          const fs = Math.round(Math.max(8, Math.min(11, 7.2 + scale * 0.07)));
          const primaryY = sy - baseR - 5;
          ctx.font = `${isCurrent || isSelected ? 'bold ' : ''}${fs}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          const primaryWidth = ctx.measureText(sys.name).width;
          const secondaryHeight = showSecondary ? 10 : 0;
          const declutterPadX = 7 + declutterStrength * 14;
          const declutterPadY = 4 + declutterStrength * 8;
          const labelBounds = {
            left: sx - primaryWidth / 2 - declutterPadX,
            right: sx + primaryWidth / 2 + declutterPadX,
            top: primaryY - fs - secondaryHeight - declutterPadY,
            bottom: primaryY + 3 + declutterPadY,
          };

          if (!isCriticalLabel && declutterStrength > 0.08 && drawnLabelBounds.some(bounds => boundsOverlap(labelBounds, bounds))) {
            ctx.restore();
            continue;
          }

          if (isCriticalLabel || declutterStrength > 0.08) {
            drawnLabelBounds.push(labelBounds);
          }
          ctx.globalAlpha = labelAlpha;
          ctx.fillStyle = isCurrent || isSelected
            ? '#fbbf24'
            : isOnRoute
              ? '#22d3ee'
              : isVisited
                ? '#cbd5e1'
                : '#94a3b8';
          ctx.fillText(sys.name, sx, primaryY);

          if (showSecondary) {
            const sl = sys.security === 'highsec' ? 'HIGH' : sys.security === 'lowsec' ? 'LOW' : 'NULL';
            ctx.font = '7px monospace';
            ctx.globalAlpha = Math.min(labelAlpha * 0.76, 0.58);
            ctx.fillStyle = sys.security === 'highsec' ? '#4ade80'
              : sys.security === 'lowsec' ? '#fb923c'
              : '#f87171';
            ctx.fillText(`${sl}  ${sys.starType}`, sx, primaryY - fs - 1);
          }
        }
      }

      ctx.restore();
    }

    // ── 4c. Animated fleet icons (per fleet group, following jump lines) ────
    // Each PlayerFleet with an active order is drawn as a color-coded arrow
    // lerping along the current leg of its route. Standalone ships (fleetId=null)
    // with solo orders are drawn with a distinct style.
    {
      const FLEET_COLOURS = ['#a78bfa', '#fb923c', '#34d399', '#f472b6', '#60a5fa'];
      const now = Date.now();
      let anyInTransit = false;

      // Draw fleet group icons
      playerFleets.forEach((fleet: PlayerFleet, fi: number) => {
        if (!fleet.fleetOrder) return;
        const { route, currentLeg, legDepartedAt } = fleet.fleetOrder;
        if (currentLeg >= route.length - 1) return;
        const fromSys = systemById.get(route[currentLeg]);
        const toSys = systemById.get(route[currentLeg + 1]);
        if (!fromSys || !toSys) return;
        const pa = project(...sysToWorld(fromSys));
        const pb = project(...sysToWorld(toSys));
        if (!pa || !pb) return;
        anyInTransit = true;
        const legDurationMs = Math.max(1000, (fleet.fleetOrder.legDurationSeconds ?? 1) * 1000);
        const t  = Math.min(1, Math.max(0, (now - legDepartedAt) / legDurationMs));
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(4, Math.min(9, avgScale * 0.04 + 3.5));
        const oc = FLEET_COLOURS[fi % FLEET_COLOURS.length];
        ctx.save();
        // Contrail
        const trailDist = sz * 5;
        const trailGrd = ctx.createLinearGradient(
          px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist, px, py,
        );
        trailGrd.addColorStop(0, oc + '00');
        trailGrd.addColorStop(1, oc + '55');
        ctx.strokeStyle = trailGrd; ctx.lineWidth = 1.8; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist);
        ctx.lineTo(px, py); ctx.stroke();
        // Fleet arrowhead
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 10; ctx.shadowColor = oc;
        ctx.fillStyle = oc;
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.48);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.48);
        ctx.closePath(); ctx.fill();
        // Ship count badge
        const shipCount = fleet.shipIds.length;
        ctx.rotate(-angle); ctx.shadowBlur = 0;
        if (shipCount > 1) {
          ctx.font = 'bold 7px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          ctx.fillStyle = oc;
          ctx.fillText(`×${shipCount}`, sz + 2, -1);
        }
        // Fleet name label (abbreviated to 8 chars)
        ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = oc + 'cc';
        ctx.fillText(fleet.name.slice(0, 10), 0, -sz - 2);
        ctx.restore();
      });

      // Draw standalone ship icons (ships with fleetId=null and an active order)
      fleetShips.filter(s => s.fleetId === null && s.fleetOrder !== null).forEach((ship, ci) => {
        const order = ship.fleetOrder!;
        const { route, currentLeg, legDepartedAt } = order;
        if (currentLeg >= route.length - 1) return;
        const fromSys = systemById.get(route[currentLeg]);
        const toSys = systemById.get(route[currentLeg + 1]);
        if (!fromSys || !toSys) return;
        const pa = project(...sysToWorld(fromSys));
        const pb = project(...sysToWorld(toSys));
        if (!pa || !pb) return;
        anyInTransit = true;
        const legDurationMs = Math.max(1000, (order.legDurationSeconds ?? 1) * 1000);
        const t  = Math.min(1, Math.max(0, (now - legDepartedAt) / legDurationMs));
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(3, Math.min(7, avgScale * 0.04 + 2.5));
        const oc = '#94a3b8'; // slate for ungrouped ships
        ctx.save();
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 6; ctx.shadowColor = oc;
        ctx.fillStyle = oc;
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.48);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.48);
        ctx.closePath(); ctx.fill();
        ctx.restore();
        void ci;
      });

      if (anyInTransit) requestNextDraw(MAP_TRANSIT_REDRAW_MS);
    }

    // ── 5. Route polyline — color-coded by security tier of each leg ─────────
    if (activeRoute && activeRoute.path.length >= 2) {
      const SEC_COLOR: Record<SystemSecurity, string> = {
        highsec: '#4ade80',
        lowsec:  '#fb923c',
        nullsec: '#f87171',
      };
      ctx.save();
      for (let i = 0; i < activeRoute.path.length - 1; i++) {
        const sa = systemById.get(activeRoute.path[i]);
        const sb = systemById.get(activeRoute.path[i + 1]);
        if (!sa || !sb) continue;
        const pa = project(...sysToWorld(sa));
        const pb = project(...sysToWorld(sb));
        if (!pa || !pb) continue;
        const legSec = activeRoute.legSecurity[i] ?? 'highsec';
        const col = SEC_COLOR[legSec];
        // Glow underlay
        ctx.setLineDash([]);
        ctx.strokeStyle = col + '28';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        // Core line
        ctx.strokeStyle = col + 'cc';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        // Dashed overlay for lowsec/nullsec to emphasise danger
        if (legSec !== 'highsec') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(pa.sx, pa.sy); ctx.lineTo(pb.sx, pb.sy); ctx.stroke();
        }
      }
      // Origin marker (cyan ring)
      const originSys = systemById.get(activeRoute.fromId);
      if (originSys) {
        const po = project(...sysToWorld(originSys));
        if (po) {
          ctx.setLineDash([]);
          ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(po.sx, po.sy, 12, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // Destination marker (gold bullseye)
      const destSys = systemById.get(activeRoute.toId);
      if (destSys) {
        const pd = project(...sysToWorld(destSys));
        if (pd) {
          ctx.setLineDash([]);
          ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 13, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = 'rgba(251,191,36,0.3)'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(pd.sx, pd.sy, 18, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.setLineDash([]); ctx.restore();
    }

    // ── 6. Player warp travel marker ──────────────────────────────────────
    // Golden arrow between exact system positions, labeled "PLAYER".
    if (warpState && warpFromSystem && warpToSystem) {
      const t = Math.min(1, Math.max(0, (Date.now() - warpState.startedAt) / (warpState.durationSeconds * 1000)));
      const pa = project(...sysToWorld(warpFromSystem));
      const pb = project(...sysToWorld(warpToSystem));
      if (pa && pb) {
        const px = pa.sx + (pb.sx - pa.sx) * t;
        const py = pa.sy + (pb.sy - pa.sy) * t;
        const angle = Math.atan2(pb.sy - pa.sy, pb.sx - pa.sx);
        const avgScale = (pa.scale + pb.scale) * 0.5;
        const sz = Math.max(4, Math.min(9, avgScale * 0.04 + 3.5));
        ctx.save();
        // Contrail
        const trailDist = sz * 5;
        const trailGrd = ctx.createLinearGradient(
          px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist, px, py,
        );
        trailGrd.addColorStop(0, '#fbbf2400');
        trailGrd.addColorStop(1, '#fbbf2444');
        ctx.strokeStyle = trailGrd; ctx.lineWidth = 1.8; ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(angle) * trailDist, py - Math.sin(angle) * trailDist);
        ctx.lineTo(px, py); ctx.stroke();
        // Golden arrowhead
        ctx.translate(px, py); ctx.rotate(angle);
        ctx.shadowBlur = 12; ctx.shadowColor = '#fbbf24';
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(sz, 0);
        ctx.lineTo(-sz * 0.65, -sz * 0.5);
        ctx.lineTo(-sz * 0.28, 0);
        ctx.lineTo(-sz * 0.65,  sz * 0.5);
        ctx.closePath(); ctx.fill();
        // "PLAYER" label
        ctx.rotate(-angle); ctx.shadowBlur = 0;
        ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(251,191,36,0.85)';
        ctx.fillText('PLAYER', 0, -sz - 2);
        ctx.restore();
        requestNextDraw(MAP_WARP_REDRAW_MS);
      }
    }

    // ── 7. Hover preview anchor for React overlay ────────────────────────
    const hovSys = hovId.current ? (systemById.get(hovId.current) ?? null) : null;
    const hovPos = hovId.current ? projCache.current.find(p => p.id === hovId.current) : null;
    if (onHoverChange) {
      const nextHover = hovSys && hovPos ? {
        systemId: hovSys.id,
        x: hovPos.sx,
        y: hovPos.sy,
      } : null;
      const prevHover = hoverPreviewRef.current;
      const changed = !prevHover || !nextHover
        ? prevHover !== nextHover
        : prevHover.systemId !== nextHover.systemId
          || Math.abs(prevHover.x - nextHover.x) > 0.75
          || Math.abs(prevHover.y - nextHover.y) > 0.75;
      if (changed) {
        hoverPreviewRef.current = nextHover;
        onHoverChange(nextHover);
      }
    }

    // ── 8. HUD ─────────────────────────────────────────────────────────────
    ctx.save();
    const orb = ((c.theta % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) * 180 / Math.PI).toFixed(0);
    const til = (c.phi * 180 / Math.PI).toFixed(0);
    ctx.font = '9px monospace'; ctx.fillStyle = 'rgba(71,85,105,0.72)';
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(`orbit:${orb}°  tilt:${til}°  ${c.dist.toFixed(0)}ly`, W - 8, H - 8);
    ctx.globalAlpha = 0.28; ctx.font = '8px monospace';
    ctx.textAlign = 'left'; ctx.fillStyle = '#334155';
    ctx.fillText('drag·orbit   shift+drag·pan   scroll·zoom   click·select   dbl·fly-in', 8, H - 8);
    ctx.restore();

    ctx.restore(); // DPR scale

    if (nextDrawDelayMs !== null) {
      scheduleRedrawRef.current(nextDrawDelayMs);
    }
  }, []);

  useImperativeHandle(ref, () => ({
    focusSystem(systemId: string, options) {
      const sys = propsRef.current.systemById.get(systemId);
      if (!sys) return;
      const [wx, wy, wz] = sysToWorld(sys);
      const c = cam.current;
      camAnim.current = {
        from: { ...c },
        to: {
          theta: c.theta,
          phi: options?.phi ?? c.phi,
          dist: Math.min(c.dist, options?.distance ?? 280),
          tx: wx,
          ty: wy,
          tz: wz,
        },
        startTime: performance.now(),
        duration: options?.durationMs ?? 700,
      };
      scheduleRedrawRef.current();
    },
  }), []);

  const clearScheduledRedraw = useCallback(() => {
    cancelAnimationFrame(rafId.current);
    if (redrawTimeoutId.current !== null) {
      window.clearTimeout(redrawTimeoutId.current);
      redrawTimeoutId.current = null;
    }
  }, []);

  const scheduleRedraw = useCallback((delayMs = 0) => {
    clearScheduledRedraw();
    if (delayMs <= 0) {
      rafId.current = requestAnimationFrame(draw);
      return;
    }
    redrawTimeoutId.current = window.setTimeout(() => {
      redrawTimeoutId.current = null;
      rafId.current = requestAnimationFrame(draw);
    }, delayMs);
  }, [clearScheduledRedraw, draw]);

  scheduleRedrawRef.current = scheduleRedraw;

  // Canvas size sync via ResizeObserver
  useEffect(() => {
    const canvas  = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const dpr = window.devicePixelRatio || 1;
    const sync = () => {
      const { width, height } = wrapper.getBoundingClientRect();
      if (!width || !height) return;
      canvas.width  = Math.round(width  * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width  = `${width}px`;
      canvas.style.height = `${height}px`;
      scheduleRedraw();
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(wrapper);
    return () => {
      ro.disconnect();
      clearScheduledRedraw();
    };
  }, [clearScheduledRedraw, scheduleRedraw]);

  // Redraw when visual inputs change.
  useEffect(() => {
    scheduleRedraw();
  }, [
    activeRoute,
    allSystems,
    currentSystemId,
    fleetShips,
    filters,
    jumpRangeLY,
    overlay,
    playerFleets,
    reachable,
    scheduleRedraw,
    searchQuery,
    selectedId,
    systemById,
    visitedSystems,
    warpFromSystem,
    warpState,
    warpToSystem,
    zSlice,
  ]);

  // Scroll zoom (non-passive so we can preventDefault)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 0.88 : 1.14;
      cam.current.dist = Math.max(25, Math.min(1500, cam.current.dist * f));
      scheduleRedraw();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [scheduleRedraw]);

  // ── Pointer handlers ──────────────────────────────────────────────────────

  const applyPanDelta = useCallback((dx: number, dy: number) => {
    const cv = canvasRef.current;
    const cW = cv ? cv.width / (window.devicePixelRatio || 1) : 600;
    const cH = cv ? cv.height / (window.devicePixelRatio || 1) : 400;
    const c = cam.current;
    const { rX, rZ, uX, uY, uZ, focalLen } = buildCam3(c.theta, c.phi, c.dist, c.tx, c.ty, c.tz, cW, cH);
    const panScale = c.dist / focalLen;
    c.tx -= rX * dx * panScale;
    c.tz -= rZ * dx * panScale;
    c.tx += uX * dy * panScale;
    c.ty += uY * dy * panScale;
    c.tz += uZ * dy * panScale;
  }, []);

  const applyOrbitDelta = useCallback((dx: number, dy: number) => {
    cam.current.theta += dx * 0.008;
    cam.current.phi = clamp(cam.current.phi - dy * 0.006, 0.06, Math.PI - 0.06);
  }, []);

  const applyZoomFactor = useCallback((factor: number) => {
    cam.current.dist = clamp(cam.current.dist * factor, 25, 1500);
  }, []);

  const hitTestProjectedSystem = useCallback((mx: number, my: number) => {
    let bestId: string | null = null;
    let bestD2 = 20 * 20;
    for (const p of projCache.current) {
      const d2 = (p.sx - mx) ** 2 + (p.sy - my) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = p.id;
      }
    }
    return bestId;
  }, []);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    drag.current = { active: true, btn: e.button, sx: e.clientX, sy: e.clientY, moved: false };
    e.currentTarget.style.cursor = 'grabbing';
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d.active) {
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      d.sx = e.clientX; d.sy = e.clientY;
      if (d.btn === 1 || e.shiftKey) {
        applyPanDelta(dx, dy);
      } else {
        applyOrbitDelta(dx, dy);
      }
      scheduleRedraw();
    } else {
      // Hover hit-test using last-frame projected cache
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      mousePos.current = { x: mx, y: my };
      const bestId = hitTestProjectedSystem(mx, my);
      if (bestId !== hovId.current) {
        hovId.current = bestId;
        scheduleRedraw();
      }
    }
  }, [applyOrbitDelta, applyPanDelta, hitTestProjectedSystem, scheduleRedraw]);

  const onMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasDrag = drag.current.moved;
    drag.current.active = false; drag.current.moved = false;
    e.currentTarget.style.cursor = 'crosshair';
    if (!wasDrag && hovId.current) {
      onSystemClick(hovId.current);
      // Smoothly pan camera to centre on the clicked system (keep orbit + distance)
      const sys = propsRef.current.systemById.get(hovId.current);
      if (sys) {
        const [wx, wy, wz] = sysToWorld(sys);
        const c = cam.current;
        camAnim.current = {
          from: { ...c },
          to: { theta: c.theta, phi: c.phi, dist: c.dist, tx: wx, ty: wy, tz: wz },
          startTime: performance.now(),
          duration: 600,
        };
        scheduleRedraw();
      }
    }
  }, [onSystemClick, scheduleRedraw]);

  const onMouseLeave = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    drag.current.active = false; drag.current.moved = false;
    e.currentTarget.style.cursor = 'crosshair';
    mousePos.current = null;
    if (hovId.current) {
      hovId.current = null;
      if (propsRef.current.onHoverChange) {
        hoverPreviewRef.current = null;
        propsRef.current.onHoverChange(null);
      }
      scheduleRedraw();
    }
  }, [scheduleRedraw]);

  const onDblClick = useCallback(() => {
    if (hovId.current) {
      // Fly in close to the hovered system
      const sys = propsRef.current.systemById.get(hovId.current);
      if (sys) {
        const [wx, wy, wz] = sysToWorld(sys);
        camAnim.current = {
          from: { ...cam.current },
          to: { theta: cam.current.theta, phi: 1.28, dist: 55, tx: wx, ty: wy, tz: wz },
          startTime: performance.now(),
          duration: 950,
        };
        scheduleRedraw();
        return;
      }
    }
    // Double-click empty space → smooth reset
    camAnim.current = {
      from: { ...cam.current },
      to: { ...CAM3_DEFAULT },
      startTime: performance.now(),
      duration: 700,
    };
    scheduleRedraw();
  }, [scheduleRedraw]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    pointerGesture.current.pointers.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    pointerGesture.current.lastTapPointerId = e.pointerId;
    pointerGesture.current.moved = false;

    if (pointerGesture.current.pointers.size >= 2) {
      const points = Array.from(pointerGesture.current.pointers.values());
      const dx = points[1].x - points[0].x;
      const dy = points[1].y - points[0].y;
      pointerGesture.current.lastDistance = Math.hypot(dx, dy);
      pointerGesture.current.lastCenter = {
        x: (points[0].x + points[1].x) * 0.5,
        y: (points[0].y + points[1].y) * 0.5,
      };
    }
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    const gesture = pointerGesture.current;
    if (!gesture.pointers.has(e.pointerId)) return;

    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const nextPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const previousPoint = gesture.pointers.get(e.pointerId)!;
    gesture.pointers.set(e.pointerId, nextPoint);

    if (gesture.pointers.size >= 2) {
      const points = Array.from(gesture.pointers.values());
      const center = {
        x: (points[0].x + points[1].x) * 0.5,
        y: (points[0].y + points[1].y) * 0.5,
      };
      const dx = points[1].x - points[0].x;
      const dy = points[1].y - points[0].y;
      const distance = Math.hypot(dx, dy);

      if (gesture.lastCenter) {
        const centerDx = center.x - gesture.lastCenter.x;
        const centerDy = center.y - gesture.lastCenter.y;
        if (Math.abs(centerDx) + Math.abs(centerDy) > 1) {
          applyPanDelta(centerDx, centerDy);
          gesture.moved = true;
        }
      }

      if (gesture.lastDistance && distance > 0) {
        const zoomFactor = clamp(gesture.lastDistance / distance, 0.85, 1.18);
        if (Math.abs(zoomFactor - 1) > 0.01) {
          applyZoomFactor(zoomFactor);
          gesture.moved = true;
        }
      }

      gesture.lastCenter = center;
      gesture.lastDistance = distance;
      scheduleRedraw();
      return;
    }

    const moveDx = nextPoint.x - previousPoint.x;
    const moveDy = nextPoint.y - previousPoint.y;
    if (Math.abs(moveDx) + Math.abs(moveDy) > 2) {
      gesture.moved = true;
    }
    applyOrbitDelta(moveDx, moveDy);
    scheduleRedraw();
  }, [applyOrbitDelta, applyPanDelta, applyZoomFactor, scheduleRedraw]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    const gesture = pointerGesture.current;
    if (!gesture.pointers.has(e.pointerId)) return;

    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const upPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const shouldSelect = gesture.pointers.size === 1 && !gesture.moved && gesture.lastTapPointerId === e.pointerId;

    gesture.pointers.delete(e.pointerId);

    if (gesture.pointers.size < 2) {
      gesture.lastCenter = null;
      gesture.lastDistance = null;
    }

    if (!shouldSelect) return;

    const hitId = hitTestProjectedSystem(upPoint.x, upPoint.y);
    if (!hitId) return;
    hovId.current = hitId;
    onSystemClick(hitId);
    const sys = propsRef.current.systemById.get(hitId);
    if (!sys) return;
    const [wx, wy, wz] = sysToWorld(sys);
    const c = cam.current;
    camAnim.current = {
      from: { ...c },
      to: { theta: c.theta, phi: c.phi, dist: c.dist, tx: wx, ty: wy, tz: wz },
      startTime: performance.now(),
      duration: 600,
    };
    scheduleRedraw();
  }, [hitTestProjectedSystem, onSystemClick, scheduleRedraw]);

  const onPointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse') return;

    pointerGesture.current.pointers.delete(e.pointerId);
    if (pointerGesture.current.pointers.size < 2) {
      pointerGesture.current.lastCenter = null;
      pointerGesture.current.lastDistance = null;
    }
  }, []);

  return (
    <div ref={wrapperRef} style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
      <canvas
        ref={canvasRef}
        style={{ display: 'block', cursor: 'crosshair', touchAction: 'none' }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseLeave}
        onDoubleClick={onDblClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      />
    </div>
  );
});
