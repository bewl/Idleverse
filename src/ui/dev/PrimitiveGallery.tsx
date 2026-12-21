import { useState, type ReactNode } from 'react';
import type { ShipClass } from '@/types/game.types';
import {
  ActionButton,
  CloseIcon,
  Dropdown,
  HullGlyph,
  IconButton,
  Inspector,
  ListRow,
  Meter,
  Panel,
  PanelHeader,
  SectionLabel,
  Segmented,
  Sheet,
  Sparkline,
  Stat,
  StatusChip,
  StatusDot,
  Timer,
  formatRate,
  hullLabel,
  type Status,
} from '@/ui/primitives';

const STATUSES: Status[] = ['active', 'done', 'pending', 'queued', 'idle', 'danger'];
const HULLS: ShipClass[] = ['shuttle', 'frigate', 'mining-frigate', 'destroyer', 'hauler', 'cruiser', 'exhumer', 'battleship'];
const SAMPLE_RATES = [4.2, 4.4, 4.1, 4.8, 5.3, 5.1, 5.9, 6.4, 6.2, 6.8];

function Swatch({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel className="overflow-hidden">
      <PanelHeader title={title} level={3} />
      <div className="p-4">{children}</div>
    </Panel>
  );
}

export default function PrimitiveGallery() {
  const [startedAt] = useState(() => Date.now());
  const [tab, setTab] = useState<'queue' | 'history'>('queue');
  const [selected, setSelected] = useState('wing-1');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [orders, setOrders] = useState('mine');
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="h-[100dvh] overflow-y-auto bg-surface-950 p-6 font-ui text-ink">
      <h1 className="font-ui text-ui-2xl font-semibold text-ink-strong">Primitives</h1>
      <p className="mt-1 text-ui-sm text-ink-subtle">Dev-only reference for the command UI building blocks. Open with ?gallery.</p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Swatch title="Type scale">
          <div className="space-y-1">
            <p className="text-ui-2xl font-semibold text-ink-strong">ui-2xl 22px heading</p>
            <p className="text-ui-xl font-semibold text-ink-strong">ui-xl 18px heading</p>
            <p className="text-ui-lg text-ink-strong">ui-lg 16px panel title</p>
            <p className="text-ui-base text-ink">ui-base 14px body</p>
            <p className="text-ui-sm text-ink-muted">ui-sm 13px secondary</p>
            <p className="text-ui-xs text-ink-subtle">ui-xs 12px meta</p>
            <p className="text-ui-2xs uppercase tracking-wider text-ink-subtle">ui-2xs 11px label</p>
            <p className="font-num text-ui-lg tabular-nums text-ink-strong">1,234,567.89 ISK</p>
          </div>
        </Swatch>

        <Swatch title="Hulls and trends">
          <div className="grid grid-cols-4 gap-3">
            {HULLS.map((shipClass, index) => (
              <figure key={shipClass} className="m-0 flex flex-col items-center gap-1">
                <HullGlyph shipClass={shipClass} status={STATUSES[index % STATUSES.length]} size={48} scaled />
                <figcaption className="text-ui-2xs text-ink-subtle">{hullLabel(shipClass)}</figcaption>
              </figure>
            ))}
          </div>
          <div className="mt-4 flex items-end gap-3">
            <span className="font-num text-ui-xl font-semibold text-ink-strong">6.8/s</span>
            <Sparkline values={SAMPLE_RATES} label="Sample ore yield trend" />
            <Sparkline values={[...SAMPLE_RATES].reverse()} status="pending" label="Sample falling trend" />
          </div>
        </Swatch>

        <Swatch title="Status">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              {STATUSES.map(status => (
                <span key={status} className="inline-flex items-center gap-2 text-ui-xs text-ink-muted">
                  <StatusDot status={status} />
                  {status}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map(status => <StatusChip key={status} status={status} />)}
            </div>
          </div>
        </Swatch>

        <Swatch title="Buttons">
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton tone="primary">Dispatch</ActionButton>
            <ActionButton>Assign</ActionButton>
            <ActionButton tone="ghost">Back</ActionButton>
            <ActionButton tone="danger">Scrap</ActionButton>
            <ActionButton disabled>Locked</ActionButton>
            <ActionButton size="sm" tone="primary">Small</ActionButton>
            <IconButton label="Close">
              <CloseIcon />
            </IconButton>
          </div>
          <div className="mt-3">
            <Segmented
              mode="tabs"
              label="Queue view"
              options={[{ value: 'queue', label: 'Queue' }, { value: 'history', label: 'History' }]}
              value={tab}
              onChange={setTab}
            />
          </div>
        </Swatch>

        <Swatch title="Dropdown">
          <div className="space-y-3">
            <Dropdown
              label="Fleet order"
              value={orders}
              onChange={setOrders}
              onHighlight={setHovered}
              className="w-full"
              options={[
                { value: 'mine', label: 'Mine', description: 'Work the nearest belt until holds are full.', group: 'Industry' },
                { value: 'haul', label: 'Haul', description: 'Carry ore back to HQ.', group: 'Industry' },
                { value: 'patrol', label: 'Patrol', description: 'Clear hostiles along the route.', group: 'Combat', trailing: <StatusDot status="pending" /> },
                { value: 'siege', label: 'Siege', description: 'Needs a battleship in the fleet.', group: 'Combat', disabled: true },
              ]}
            />
            <Dropdown label="Action menu" value="" placeholder="Add an order…" onChange={() => undefined} className="w-full" options={[{ value: 'a', label: 'Dock' }, { value: 'b', label: 'Refit' }]} />
            <p className="text-ui-2xs text-ink-subtle">Hovering: {hovered ?? 'nothing'}</p>
          </div>
        </Swatch>

        <Swatch title="Meters and timers">
          <div className="space-y-3">
            <Meter value={0.68} label="Ore hold" showValue />
            <Meter value={0.92} status="pending" label="Storage" showValue size="md" />
            <Meter value={0.3} status="queued" label="Queued" showValue />
            <Timer endsAt={startedAt + 95_000} durationSeconds={120} label="Mining cycle" />
            <Timer endsAt={startedAt + 7_500_000} durationSeconds={9_000} label="Skill training" status="queued" />
            <Timer endsAt={startedAt - 1_000} durationSeconds={60} label="Finished job" />
          </div>
        </Swatch>

        <Swatch title="Stats">
          <dl className="grid grid-cols-3 gap-4">
            <Stat label="Credits" value="5.0K" meta="ISK" />
            <Stat label="Income" value={formatRate(12.44)} tone="positive" meta="ISK" />
            <Stat label="Storage" value="92%" tone="warning" meta="near cap" />
          </dl>
        </Swatch>

        <Panel className="overflow-hidden">
          <PanelHeader eyebrow="Fleet" title="Mining Wing Alpha" meta="3 wings" actions={<ActionButton size="sm" onClick={() => setSheetOpen(true)}>Open sheet</ActionButton>} />
          <SectionLabel trailing="3">Wings</SectionLabel>
          <ListRow
            title="Wing 1 · Venture"
            subtitle="Mining · New Aether belt 2"
            status="active"
            value="68%"
            selected={selected === 'wing-1'}
            onSelect={() => setSelected('wing-1')}
            detail={<Meter value={0.68} label="Wing 1 hold" />}
          />
          <ListRow
            title="Wing 2 · Procurer"
            subtitle="Hauling to Sanctum Hub"
            status="pending"
            value={<Timer endsAt={startedAt + 42_000} durationSeconds={90} label="Haul" showMeter={false} />}
            selected={selected === 'wing-2'}
            onSelect={() => setSelected('wing-2')}
          />
          <ListRow title="Wing 3 · Reserve" subtitle="Docked" status="idle" selected={selected === 'wing-3'} onSelect={() => setSelected('wing-3')} />
        </Panel>

        <Inspector
          eyebrow="System"
          title="New Aether"
          status={<StatusChip status="done">High-sec</StatusChip>}
          onClose={() => undefined}
          footer={<><ActionButton tone="primary">Set route</ActionButton><ActionButton>Open system</ActionButton></>}
          className="h-[22rem]"
        >
          <SectionLabel>Belts</SectionLabel>
          <ListRow title="Belt 1" subtitle="Veldspar · 64% remaining" status="active" detail={<Meter value={0.64} label="Belt 1 remaining" />} />
          <ListRow title="Belt 2" subtitle="Respawning" status="queued" value={<Timer endsAt={startedAt + 300_000} durationSeconds={600} label="Belt respawn" showMeter={false} />} />
          <SectionLabel>Presence</SectionLabel>
          <ListRow title="Mining Wing Alpha" subtitle="2 wings active" status="active" />
        </Inspector>
      </div>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Wing 1 · Venture" actions={<ActionButton size="sm" tone="primary">Recall</ActionButton>}>
        <SectionLabel>Cargo</SectionLabel>
        <ListRow title="Veldspar" value="1,240 m³" />
        <ListRow title="Scordite" value="380 m³" />
      </Sheet>
    </div>
  );
}
