import { useMemo } from 'react';
import { useHqGo } from '@/ui/features/hq/hqGo';
import type { HqMap } from '@/ui/features/hq/model/types';
import { ChartLegend, useChartTip } from '@/ui/primitives/charts';

interface HqMapViewProps {
  map: HqMap;
  /** <summary>True for the small map on the Overview: regions only.</summary> */
  small?: boolean;
}

type Region = HqMap['regions'][number];

/** <summary>Moves region names down where they would cover one another.</summary> */
function spread(regions: readonly Region[], font: number): Region[] {
  const placed: Region[] = [];
  const width = (region: Region) => Math.max(region.name.length, region.label.length) * font * 0.58;
  for (const region of [...regions].sort((a, b) => a.y - b.y)) {
    let y = region.y;
    for (const other of placed) if (Math.abs(other.x - region.x) < (width(other) + width(region)) / 2 && Math.abs(other.y - y) < font * 2.7) y = other.y + font * 2.7;
    placed.push({ ...region, y });
    placed.sort((a, b) => a.y - b.y);
  }
  return placed;
}

/** <summary>The regions of the galaxy with every charted system. Regions and systems open their own page.</summary> */
export function HqMapView({ map, small = false }: HqMapViewProps) {
  const open = useHqGo();
  const tip = useChartTip();
  const unit = small ? Math.max(map.height / 230, map.width / 400) : Math.max(map.height / 640, map.width / 1080);
  const font = (small ? 12 : 13) * unit;
  const labels = useMemo(() => spread(map.regions.filter(region => region.named && !region.faded), font), [map, font]);
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${map.width} ${map.height}`} className={small ? 'mx-auto h-[230px] w-full' : 'mx-auto max-h-[640px] w-full'} role="group" aria-label="Map of the regions" onPointerLeave={tip.hide}>
        {map.regions.map(region => (
          <path
            key={region.index} d={region.path} fill={region.fill} stroke="#0d1322" strokeWidth={3 * unit} strokeLinejoin="round" opacity={region.faded ? 0.35 : 1}
            className="cursor-pointer outline-none hover:brightness-125 focus-visible:stroke-cyan-400" role="button" tabIndex={0} aria-label={`${region.name}, ${region.label}`}
            onClick={() => open(region.go)} onKeyDown={event => { if (event.key === 'Enter') open(region.go); }}
            onPointerMove={event => tip.show(event, region.name, region.lines)}
          />
        ))}
        {!small && map.systems.map(system => (
          <g key={system.id} opacity={system.faded ? 0.3 : 1}>
            <circle cx={system.x} cy={system.y} r={system.size} fill={system.color} stroke={system.size >= map.outlineFrom ? '#0d1322' : 'none'} strokeWidth={1.5 * unit} className="pointer-events-none" />
            <circle cx={system.x} cy={system.y} r={Math.max(system.size, 8 * unit)} fill="transparent" className="cursor-pointer hover:stroke-cyan-300" strokeWidth={1.5 * unit} onClick={() => open(system.go)} onPointerMove={event => { event.stopPropagation(); tip.show(event, system.tag ? `${system.name}, ${system.tag}` : system.name, system.lines); }} />
          </g>
        ))}
        {labels.map(region => (
          <text key={region.index} x={region.x} y={region.y} textAnchor="middle" className="pointer-events-none select-none font-ui" fill="#e2e8f0" stroke="#0d1322" strokeWidth={4 * unit} strokeLinejoin="round" paintOrder="stroke" fontSize={font}>
            <tspan x={region.x}>{region.name}</tspan>
            <tspan x={region.x} dy="1.3em" fill="#cbd5e1" className="font-num">{region.label}</tspan>
          </text>
        ))}
      </svg>
      {!small && map.key.length > 0 && <ChartLegend items={map.key} />}
    </div>
  );
}
