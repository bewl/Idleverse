import { useEffect, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { canDispatchHaulers, canHaulFleetToHq } from '@/game/selectors/fleetActions';
import type { FleetStall } from '@/game/selectors/fleets';
import { selectMiningOverview, type MinedBelt, type MinedOre, type MiningFleet } from '@/game/selectors/mining';
import { FleetFormation } from '@/ui/features/fleets/FleetFormation';
import { DetailSection, StageCard } from '@/ui/features/fleets/rosterParts';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { useHoldEta } from '@/ui/hooks/useHoldEta';
import { SECURITY_LABEL, SECURITY_STATUS } from '@/ui/inspector/inspectorData';
import { ActionButton, DockedHeader, GoodArt, HullArt, Meter, StatusChip, formatCountdown, formatRate, useNow } from '@/ui/primitives';

const STALL_TEXT: Record<FleetStall, string> = {
  'hold-full': 'Stopped: hold full',
  'mined-out': 'Stopped: belt mined out',
  'no-pilot': 'Stopped: no pilot',
};

function rateText(rate: number): string {
  return formatRate(rate).replace('+', '');
}

function OreTile({ ore }: { ore: MinedOre }) {
  return (
    <li className="flex min-h-[62px] items-center gap-2.5 rounded-xl bg-slate-400/[0.055] py-1.5 pl-2.5 pr-3 font-ui">
      <GoodArt resourceId={ore.resourceId} size={46} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-ui-sm font-semibold text-ink-strong">{resourceName(ore.resourceId)}</span>
        <span className="truncate font-num text-ui-xs text-emerald-300">{rateText(ore.rate)}</span>
        <span className="truncate text-ui-xs text-ink-subtle"><span className="font-num">{formatResourceAmount(ore.stock, 0)}</span> at HQ</span>
      </span>
    </li>
  );
}

function BeltRow({ belt }: { belt: MinedBelt }) {
  const now = useNow();
  return (
    <li className="flex min-h-[52px] items-center gap-3 font-ui">
      <GoodArt resourceId={belt.resourceIds[0] ?? ''} size={44} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate text-ui-sm font-semibold text-ink-strong">{belt.name}</span>
          <StatusChip status={SECURITY_STATUS[belt.security]}>{SECURITY_LABEL[belt.security]}</StatusChip>
        </span>
        <span className="truncate text-ui-xs text-ink-muted">
          {belt.resourceIds.map(resourceName).join(', ')} · {belt.wingNames.join(', ')} · <span className="font-num">{belt.shipCount}</span> {belt.shipCount === 1 ? 'miner' : 'miners'}
        </span>
      </span>
      <span className="shrink-0 text-right font-num text-ui-sm">
        {belt.respawnAt !== null
          ? <span className="text-amber-300">back in {formatCountdown(Math.max(0, (belt.respawnAt - now) / 1000))}</span>
          : <span className="text-emerald-300">{rateText(belt.rate)}</span>}
      </span>
    </li>
  );
}

function MiningFleetCard({ entry, focused }: { entry: MiningFleet; focused: boolean }) {
  const { summary } = entry;
  const canSendHaulers = useGameStore(s => canDispatchHaulers(s.state, summary.id));
  const canHaul = useGameStore(s => canHaulFleetToHq(s.state, summary.id));
  const haulFleetToHQ = useGameStore(s => s.haulFleetToHQ);
  const dispatchHaulers = useGameStore(s => s.dispatchHaulingWingToHQ);
  const navigate = useUiStore(s => s.navigate);
  const eta = useHoldEta(`hold:${summary.id}`, summary.holdUsed, summary.holdCapacity);
  const fraction = summary.holdFraction ?? 0;
  const etaText = fraction >= 1 ? ' · full' : eta !== null && eta > 0 ? ` · full in ${formatCountdown(eta)}` : '';
  return (
    <div ref={focused ? node => node?.scrollIntoView({ block: 'start' }) : undefined}>
      <StageCard
        art={<FleetFormation hulls={summary.hulls} />}
        tall
        title={summary.name}
        tone={summary.stall ? 'pending' : 'active'}
        status={summary.stall ? STALL_TEXT[summary.stall] : <span className="font-num text-emerald-300">{rateText(entry.rate)}</span>}
        trailing={`${entry.systemName} · ${entry.minerCount} ${entry.minerCount === 1 ? 'miner' : 'miners'}`}
      >
        <ul className="flex flex-col gap-1">
          {entry.belts.map(belt => <BeltRow key={belt.beltId} belt={belt} />)}
        </ul>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 font-ui text-ui-sm text-ink-muted">
            <span>Hold <span className="font-num text-ink-strong">{Math.round(fraction * 100)}%{etaText}</span></span>
            <span className="font-num text-ui-xs">{formatResourceAmount(summary.holdUsed, 0)} / {formatResourceAmount(summary.holdCapacity, 0)} m³</span>
          </div>
          <Meter value={fraction} label={`${summary.name}: hold`} status={fraction >= 0.9 ? 'pending' : 'active'} size="md" />
        </div>
        <div className="flex flex-wrap gap-2">
          {canSendHaulers && <ActionButton tone="solid" size="lg" onClick={() => dispatchHaulers(summary.id)}>Send haulers</ActionButton>}
          {!canSendHaulers && canHaul && <ActionButton tone="solid" size="lg" onClick={() => haulFleetToHQ(summary.id)}>Haul to HQ now</ActionButton>}
          <ActionButton tone="quiet" size="lg" onClick={() => navigate('fleet', { entityType: 'fleet', entityId: summary.id })}>Open fleet</ActionButton>
        </div>
      </StageCard>
    </div>
  );
}

/** <summary>The Mining panel: every ore coming in with its rate and stock, then each mining fleet with its belts, its hold and the haul to HQ.</summary> */
export function MiningPanel() {
  const state = useGameStore(s => s.state);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const navigate = useUiStore(s => s.navigate);
  const [focusedFleetId, setFocusedFleetId] = useState<string | null>(null);
  const { fleets, ores, rate } = selectMiningOverview(state);
  const hasProduction = !!state.unlocks['system-reprocessing'] || !!state.unlocks['system-manufacturing'];

  useEffect(() => {
    if (focusTarget?.entityType !== 'fleet') return;
    setFocusedFleetId(focusTarget.entityId);
    clearFocus();
  }, [focusTarget, clearFocus]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader
        title="Mining"
        summary={fleets.length > 0 ? `${fleets.length} ${fleets.length === 1 ? 'fleet' : 'fleets'} mining · ${rateText(rate)}` : 'No fleet is mining'}
        actions={hasProduction ? <ActionButton size="sm" tone="quiet" onClick={() => navigate('manufacturing')}>Production</ActionButton> : undefined}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-1">
        {fleets.length === 0 && (
          <StageCard
            art={<HullArt shipClass="mining-frigate" width={206} className="absolute right-5 top-1" />}
            title="No fleet is mining"
            status="Send a mining wing to a belt"
            tone="pending"
          >
            <ActionButton tone="solid" size="lg" className="self-start" onClick={() => navigate('fleet')}>Open Fleets</ActionButton>
          </StageCard>
        )}
        {ores.length > 0 && (
          <DetailSection title="Ore coming in" trailing={rateText(rate)}>
            <ul className="grid grid-cols-2 gap-[7px] sm:grid-cols-3">
              {ores.map(ore => <OreTile key={ore.resourceId} ore={ore} />)}
            </ul>
          </DetailSection>
        )}
        {fleets.map(entry => <MiningFleetCard key={entry.summary.id} entry={entry} focused={entry.summary.id === focusedFleetId} />)}
      </div>
    </div>
  );
}
