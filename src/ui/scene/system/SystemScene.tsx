import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { StarSystem } from '@/types/galaxy.types';
import { cx } from '@/ui/primitives';
import { BODY_LABEL } from '@/game/selectors/system';
import { TILT, type PlacedBody, type ScenePoint, type SystemLayout } from '@/ui/scene/system/systemLayout';
import { OPERATION_COLOR } from '@/ui/scene/galaxy/operationsView';

/** <summary>Something on the scene that can be picked.</summary> */
export type SystemSelection =
  | { kind: 'body'; id: string }
  | { kind: 'anomaly'; id: string }
  | { kind: 'fleet'; id: string }
  | { kind: 'station' }
  | { kind: 'outpost' };

/** <summary>A marker drawn on the scene with a label beside it.</summary> */
export interface SceneMarker {
  key: string;
  selection: SystemSelection;
  point: ScenePoint;
  glyph: 'fleet' | 'anomaly' | 'signal' | 'station' | 'outpost';
  label: string;
  detail: string;
  accent?: string;
  tone: 'cyan' | 'violet' | 'slate' | 'emerald' | 'amber';
}

const TONE_COLOR: Record<SceneMarker['tone'], string> = {
  cyan: OPERATION_COLOR.mining,
  violet: OPERATION_COLOR.outpost,
  slate: '#94a3b8',
  emerald: OPERATION_COLOR.trade,
  amber: '#fbbf24',
};

const SELECTED_COLOR = '#fbbf24';

function SelectionRing({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g aria-hidden="true" fill="none">
      <circle cx={x} cy={y} r={r} stroke={SELECTED_COLOR} strokeWidth={1.5} />
      <circle cx={x} cy={y} r={r + 5} stroke="rgba(251,191,36,0.16)" strokeWidth={2} />
    </g>
  );
}

function mix(hex: string, target: string, amount: number): string {
  const parse = (value: string) => {
    const clean = value.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const number = Number.parseInt(full, 16);
    return Number.isNaN(number) ? [128, 128, 128] : [(number >> 16) & 255, (number >> 8) & 255, number & 255];
  };
  const a = parse(hex);
  const b = parse(target);
  const out = a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
  return `#${out.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}

function sameSelection(a: SystemSelection | null, b: SystemSelection): boolean {
  if (!a || a.kind !== b.kind) return false;
  if ('id' in a && 'id' in b) return a.id === b.id;
  return true;
}

function activate(handler: () => void) {
  return (event: KeyboardEvent<SVGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handler();
    }
  };
}

function placeTags(markers: SceneMarker[], width: number, centreX: number): Array<SceneMarker & { left: number; top: number }> {
  const placed: Array<SceneMarker & { left: number; top: number; w: number }> = [];
  const sorted = [...markers].sort((a, b) => a.point.y - b.point.y);
  for (const marker of sorted) {
    const w = 44 + (marker.label.length + marker.detail.length) * 6.6;
    let left = marker.point.x < centreX ? marker.point.x - 14 - w : marker.point.x + 14;
    if (left + w > width - 8) left = marker.point.x - 14 - w;
    if (left < 8) left = marker.point.x + 14;
    let top = marker.point.y - 34;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const clash = placed.find(other => Math.abs(other.top - top) < 30 && left < other.left + other.w && other.left < left + w);
      if (!clash) break;
      top = clash.top + 32;
    }
    placed.push({ ...marker, left: Math.max(8, left), top: Math.max(8, top), w });
  }
  return placed;
}

function Glyph({ marker, selected }: { marker: SceneMarker; selected: boolean }) {
  const { x, y } = marker.point;
  if (marker.glyph === 'fleet') {
    return (
      <g aria-hidden="true">
        <g fill="#e2e8f0">
          {[[-6, -4], [5, 0], [-2, 7]].map(([dx, dy]) => (
            <path key={`${dx}:${dy}`} d={`M${x + dx - 4} ${y + dy - 2.5}l8 2.5-8 2.5 1.8-2.5z`} transform={`rotate(-22 ${x + dx} ${y + dy})`} />
          ))}
        </g>
        {selected && <SelectionRing x={x} y={y} r={15} />}
      </g>
    );
  }
  if (marker.glyph === 'anomaly') {
    return (
      <g aria-hidden="true">
        <circle cx={x} cy={y} r={30} fill="url(#sys-anomaly)" />
        <circle cx={x} cy={y} r={2.2} fill="#ede9fe" />
        {selected && <SelectionRing x={x} y={y} r={18} />}
      </g>
    );
  }
  if (marker.glyph === 'signal') {
    return (
      <g aria-hidden="true">
        <circle cx={x} cy={y} r={11} fill="none" stroke="rgba(148,163,184,.35)" strokeDasharray="2 4" />
        <circle cx={x} cy={y} r={1.6} fill="#94a3b8" />
        {selected && <SelectionRing x={x} y={y} r={17} />}
      </g>
    );
  }
  if (marker.glyph === 'outpost') {
    const hex = Array.from({ length: 6 }, (_, index) => {
      const angle = (Math.PI / 3) * index + Math.PI / 6;
      return `${(x + Math.cos(angle) * 8).toFixed(1)},${(y + Math.sin(angle) * 8 * 0.7).toFixed(1)}`;
    }).join(' ');
    return (
      <g aria-hidden="true">
        <polygon points={hex} fill="rgba(167,139,250,.16)" stroke={OPERATION_COLOR.outpost} strokeWidth={1.4} />
        {selected && <SelectionRing x={x} y={y} r={15} />}
      </g>
    );
  }
  return (
    <g aria-hidden="true" fill="none">
      <ellipse cx={x} cy={y} rx={12} ry={4.6} stroke="rgba(103,232,249,.35)" strokeWidth={3} />
      <ellipse cx={x} cy={y} rx={12} ry={4.6} stroke="#94a3b8" strokeWidth={1.4} />
      <rect x={x - 1.6} y={y - 6} width={3.2} height={6} fill="#cbd5e1" />
      {selected && <SelectionRing x={x} y={y} r={17} />}
    </g>
  );
}

function PlanetShape({ entry }: { entry: PlacedBody }) {
  const { body, x, y, radius } = entry;
  const ringed = body.type === 'gas-giant' || body.type === 'ice-giant';
  const tilt = -12;
  return (
    <g aria-hidden="true">
      {ringed && (
        <path
          d={`M${x - radius * 1.9} ${y}a${radius * 1.9} ${radius * 0.5} 0 0 1 ${radius * 3.8} 0`}
          fill="none"
          stroke={mix(body.color, '#ffffff', 0.4)}
          strokeOpacity={0.18}
          strokeWidth={1.6}
          transform={`rotate(${tilt} ${x} ${y})`}
        />
      )}
      <circle cx={x} cy={y} r={radius} fill={`url(#sys-body-${body.id})`} />
      {ringed && (
        <path
          d={`M${x + radius * 1.9} ${y}a${radius * 1.9} ${radius * 0.5} 0 0 1 ${-radius * 3.8} 0`}
          fill="none"
          stroke={mix(body.color, '#ffffff', 0.4)}
          strokeOpacity={0.34}
          strokeWidth={1.6}
          transform={`rotate(${tilt} ${x} ${y})`}
        />
      )}
    </g>
  );
}

/** <summary>The tilted, still picture of one system: star, planets, belts and markers, all clickable.</summary> */
/**
 * <summary>The still backdrop behind a system map: faint nebula colour and distant stars. It stays put while the system itself zooms in or out.</summary>
 * <param name="layout">The system's layout, which holds the size and the star field.</param>
 */
export function SystemBackdrop({ layout }: { layout: SystemLayout }) {
  const { width, height } = layout;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <defs>
        <radialGradient id="sys-neb1" cx="80%" cy="18%" r="45%"><stop offset="0" stopColor="rgb(55,12,140)" stopOpacity=".2" /><stop offset="1" stopColor="rgb(55,12,140)" stopOpacity="0" /></radialGradient>
        <radialGradient id="sys-neb2" cx="12%" cy="88%" r="50%"><stop offset="0" stopColor="rgb(10,28,120)" stopOpacity=".2" /><stop offset="1" stopColor="rgb(10,28,120)" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={width} height={height} fill="url(#sys-neb1)" />
      <rect width={width} height={height} fill="url(#sys-neb2)" />
      <path d={layout.stars.dim} fill="#94a3b8" opacity=".35" />
      <path d={layout.stars.mid} fill="#cbd5e1" opacity=".55" />
      <path d={layout.stars.bright} fill="#f8fafc" opacity=".85" />
    </svg>
  );
}

export function SystemScene({
  system,
  layout,
  markers,
  selection,
  beltNotes,
  onSelect,
  overlay,
}: {
  system: StarSystem;
  layout: SystemLayout;
  markers: SceneMarker[];
  selection: SystemSelection | null;
  beltNotes: Record<string, { text: string; tone: 'cyan' | 'slate' | 'amber' }>;
  onSelect: (selection: SystemSelection | null) => void;
  overlay?: ReactNode;
}) {
  const [hovered, setHovered] = useState<PlacedBody | null>(null);
  const { width, height, cx: sx, cy: sy, starRadius } = layout;
  const tags = useMemo(() => placeTags(markers, width, sx), [markers, width, sx]);
  const planets = layout.bodies;
  const backPlanets = planets.filter(entry => !entry.front);
  const frontPlanets = planets.filter(entry => entry.front);
  const selectedBelt = selection?.kind === 'body' ? layout.belts.find(belt => belt.body.id === selection.id) : null;
  const selectedPlanet = selection?.kind === 'body' ? planets.find(entry => entry.body.id === selection.id) : null;
  const beltCount = layout.belts.length;
  const planetCount = planets.filter(entry => entry.body.type !== 'moon').length;

  const planetHit = (entry: PlacedBody) => (
    <circle
      key={`hit-${entry.body.id}`}
      cx={entry.x}
      cy={entry.y}
      r={entry.radius + 10}
      fill="transparent"
      role="button"
      tabIndex={0}
      aria-label={`${entry.body.name}, ${BODY_LABEL[entry.body.type].toLowerCase()}`}
      className="cursor-pointer outline-none"
      onMouseEnter={() => setHovered(entry)}
      onMouseLeave={() => setHovered(current => (current === entry ? null : current))}
      onFocus={() => setHovered(entry)}
      onBlur={() => setHovered(null)}
      onClick={event => {
        event.stopPropagation();
        onSelect({ kind: 'body', id: entry.body.id });
      }}
      onKeyDown={activate(() => onSelect({ kind: 'body', id: entry.body.id }))}
    />
  );

  return (
    <div className="absolute inset-0 overflow-hidden">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0"
        role="img"
        aria-label={`${system.name} seen at an angle: ${planetCount} planet${planetCount === 1 ? '' : 's'} and ${beltCount} asteroid belt${beltCount === 1 ? '' : 's'} around the star.`}
        onClick={() => onSelect(null)}
      >
        <defs>
          <radialGradient id="sys-bloom" cx={sx} cy={sy} r={layout.outerRx * 0.55} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={mix(system.starColor, '#ffffff', 0.85)} stopOpacity=".55" />
            <stop offset=".08" stopColor={mix(system.starColor, '#ffffff', 0.4)} stopOpacity=".32" />
            <stop offset=".3" stopColor={system.starColor} stopOpacity=".09" />
            <stop offset="1" stopColor={system.starColor} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sys-sun" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".55" stopColor={mix(system.starColor, '#ffffff', 0.75)} />
            <stop offset=".85" stopColor={mix(system.starColor, '#ffffff', 0.25)} />
            <stop offset="1" stopColor={system.starColor} />
          </radialGradient>
          <radialGradient id="sys-anomaly" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#c4b5fd" stopOpacity="0" />
            <stop offset=".55" stopColor="#a78bfa" stopOpacity=".35" />
            <stop offset=".72" stopColor="#7c3aed" stopOpacity=".12" />
            <stop offset="1" stopColor="#7c3aed" stopOpacity="0" />
          </radialGradient>
          {planets.map(entry => (
            <radialGradient key={entry.body.id} id={`sys-body-${entry.body.id}`} cx={entry.x < sx ? '68%' : '32%'} cy="34%" r="72%">
              <stop offset="0" stopColor={mix(entry.body.color, '#ffffff', 0.45)} />
              <stop offset=".55" stopColor={entry.body.color} />
              <stop offset="1" stopColor={mix(entry.body.color, '#05070d', 0.85)} />
            </radialGradient>
          ))}
        </defs>

        <g fill="none" stroke="rgba(148,163,184,.08)" strokeWidth={1} strokeDasharray="2 6">
          {layout.orbits.map(orbit => <ellipse key={orbit.rx} cx={sx} cy={sy} rx={orbit.rx} ry={orbit.ry} />)}
        </g>
        {layout.belts.map(belt => (
          <ellipse key={`haze-${belt.body.id}`} cx={sx} cy={sy} rx={belt.rx} ry={belt.ry} fill="none" stroke={belt.palette[1]} strokeOpacity={0.12} strokeWidth={belt.width * 1.8} />
        ))}
        {layout.belts.filter(belt => beltNotes[belt.body.id]?.tone === 'cyan').map(belt => (
          <ellipse key={`ops-${belt.body.id}`} cx={sx} cy={sy} rx={belt.rx} ry={belt.ry} fill="none" stroke={OPERATION_COLOR.mining} strokeOpacity={0.28} strokeWidth={1.2} />
        ))}
        {selectedBelt && (
          <ellipse cx={sx} cy={sy} rx={selectedBelt.rx} ry={selectedBelt.ry} fill="none" stroke="rgba(251,191,36,.18)" strokeWidth={selectedBelt.width * 2.4} />
        )}

        {layout.belts.map(belt => (
          <g key={`back-${belt.body.id}`} aria-hidden="true">
            <path d={belt.back[0]} fill={belt.palette[0]} />
            <path d={belt.back[1]} fill={belt.palette[1]} />
          </g>
        ))}
        {backPlanets.map(entry => <PlanetShape key={entry.body.id} entry={entry} />)}

        <rect width={width} height={height} fill="url(#sys-bloom)" pointerEvents="none" />
        <circle cx={sx} cy={sy} r={starRadius} fill="url(#sys-sun)" />

        {layout.belts.map(belt => (
          <g key={`front-${belt.body.id}`} aria-hidden="true">
            <path d={belt.front[0]} fill={belt.palette[2]} />
            <path d={belt.front[1]} fill={belt.palette[3]} />
            <path d={belt.front[2]} fill={belt.palette[4]} />
          </g>
        ))}
        {frontPlanets.map(entry => <PlanetShape key={entry.body.id} entry={entry} />)}

        {selectedPlanet && (
          <SelectionRing x={selectedPlanet.x} y={selectedPlanet.y} r={selectedPlanet.radius + 7} />
        )}

        {layout.belts.map(belt => (
          <ellipse
            key={`hit-${belt.body.id}`}
            cx={sx}
            cy={sy}
            rx={belt.rx}
            ry={belt.ry}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(18, belt.width * 2.2)}
            pointerEvents="stroke"
            role="button"
            tabIndex={0}
            aria-label={`${belt.body.name}, asteroid belt`}
            className="cursor-pointer outline-none"
            onClick={event => {
              event.stopPropagation();
              onSelect({ kind: 'body', id: belt.body.id });
            }}
            onKeyDown={activate(() => onSelect({ kind: 'body', id: belt.body.id }))}
          />
        ))}
        {planets.map(planetHit)}

        {markers.map(marker => (
          <g key={marker.key}>
            <Glyph marker={marker} selected={sameSelection(selection, marker.selection)} />
          </g>
        ))}
      </svg>

      {layout.belts.map(belt => {
        const note = beltNotes[belt.body.id];
        const point = belt.labelPoint;
        return (
          <button
            key={`label-${belt.body.id}`}
            type="button"
            className="absolute -translate-x-1/2 rounded-sm px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400 transition-colors hover:bg-[rgba(0,0,8,0.8)] hover:text-slate-100"
            style={{ left: point.x, top: point.y + belt.width + 4 }}
            onClick={() => onSelect({ kind: 'body', id: belt.body.id })}
          >
            {belt.body.name.split(' ').slice(-2).join(' ')}
            {note && (
              <span className="ml-1.5" style={{ color: note.tone === 'cyan' ? OPERATION_COLOR.mining : note.tone === 'amber' ? '#fbbf24' : '#64748b' }}>· {note.text}</span>
            )}
          </button>
        );
      })}

      {tags.map(tag => (
        <button
          key={`tag-${tag.key}`}
          type="button"
          onClick={() => onSelect(tag.selection)}
          className={cx(
            'absolute flex items-center gap-2 whitespace-nowrap rounded-sm border bg-[rgba(0,0,8,0.78)] px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-cyan-300/50',
            sameSelection(selection, tag.selection) ? 'border-amber-300/70' : 'border-slate-500/25',
          )}
          style={{ left: tag.left, top: tag.top }}
        >
          <span className={cx('h-1.5 w-1.5 shrink-0', tag.glyph === 'anomaly' || tag.glyph === 'signal' ? 'rotate-45' : 'rounded-full')} style={{ background: TONE_COLOR[tag.tone] }} aria-hidden="true" />
          <span className="font-semibold text-slate-100">{tag.label}</span>
          <span className="uppercase tracking-wider text-slate-400">{tag.detail}</span>
          {tag.accent && <span className="text-amber-300">{tag.accent}</span>}
        </button>
      ))}

      {hovered && (
        <div
          role="tooltip"
          className="pointer-events-none absolute whitespace-nowrap rounded-sm border border-slate-500/30 bg-[rgba(0,0,8,0.9)] px-2 py-1 font-mono text-[11px] text-slate-100"
          style={{ left: hovered.x + hovered.radius + 10, top: hovered.y + hovered.radius * TILT + 6 }}
        >
          {hovered.body.name} <span className="text-ink-muted">· {BODY_LABEL[hovered.body.type].toLowerCase()}</span>
        </div>
      )}

      {overlay}
    </div>
  );
}
