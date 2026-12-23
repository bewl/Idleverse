import type { Contract, ContractKind } from '@/types/paths.types';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { CONTRACT_NAME, contractFleetBlocker, contractOffers, contractPayer, contractTitle, contractWorth, contractsOpen, earlyBonus, maxContracts, offersChangeAt, supplySource, unitsReady } from '@/game/paths/contracts';
import { openContracts, unitsLeft } from '@/game/paths/contract.rules';
import { rankOpens } from '@/game/paths/ranks';
import { orderMargin } from '@/game/selectors/pathLeads';
import { computeFleetCargoCapacity } from '@/game/systems/fleet/fleet.logic';
import { cargoSkillsOf } from '@/game/systems/fleet/shipSkills';
import { useGameStore } from '@/stores/gameStore';
import { DetailSection, QuietNote } from '@/ui/features/fleets/rosterParts';
import { FactRow, FleetSend, LockedPart, PathItem } from '@/ui/features/paths/pathParts';
import { placeText, ratingText, systemName, timeLeft } from '@/ui/features/paths/pathFormat';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { ActionButton, GoodArt, Meter, PlaceArt } from '@/ui/primitives';

const KINDS: readonly ContractKind[] = ['protect', 'supply', 'bulk', 'tech', 'warship'];

function ContractArt({ contract }: { contract: Contract }) {
  return contract.resourceId ? <GoodArt resourceId={contract.resourceId} size={52} /> : <PlaceArt place="combat" width={72} height={48} />;
}

function SendOnContract({ contract, taken }: { contract: Contract; taken: boolean }) {
  const { state, run } = usePaths();
  const accept = useGameStore(s => s.acceptContract);
  const send = useGameStore(s => s.sendOnContract);
  const { fleet } = state.systems;
  return (
    <FleetSend
      label={taken ? 'Send fleet' : 'Take and send'}
      blocker={fleetId => contractFleetBlocker(state, contract, fleetId)}
      detail={fleetId => contract.kind === 'protect' ? ratingText(state, fleetId) : `Hold ${formatResourceAmount(computeFleetCargoCapacity(fleet.fleets[fleetId], fleet.ships, cargoSkillsOf(state)), 0)} m³`}
      onSend={fleetId => run(() => taken ? send(contract.id, fleetId) : accept(contract.id, fleetId), taken ? 'Fleet sent.' : 'Contract taken.')}
    />
  );
}

function OpenContract({ contract }: { contract: Contract }) {
  const { state, run } = usePaths();
  const deliver = useGameStore(s => s.deliverContract);
  const drop = useGameStore(s => s.dropContract);
  const guard = contract.kind === 'protect';
  const supply = contract.kind === 'supply';
  const ready = guard || supply ? 0 : Math.min(unitsReady(state, contract), unitsLeft(contract));
  const done = guard ? (contract.guarded ?? 0) / (contract.guardHours ?? 1) : (contract.delivered ?? 0) / (contract.units ?? 1);
  const fleetId = contract.fleetId ?? (state.systems.fleet.tradeRoutes ?? []).find(route => route.contractId === contract.id)?.fleetId;
  const fleetName = fleetId ? state.systems.fleet.fleets[fleetId]?.name : undefined;
  return (
    <PathItem
      tone="active"
      art={<ContractArt contract={contract} />}
      title={contractTitle(state, contract)}
      detail={`${contractPayer(state, contract)} · ${placeText(state, contract.systemId)}`}
      action={guard || supply
        ? fleetName ? undefined : <SendOnContract contract={contract} taken />
        : <ActionButton size="sm" tone="solid" disabled={ready <= 0} onClick={() => run(() => deliver(contract.id), 'Handed over.')}>{ready > 0 ? `Hand over ${formatResourceAmount(ready, 0)}` : 'Nothing in stock yet'}</ActionButton>}
    >
      <Meter value={done} size="md" showValue label="Progress" valueText={guard ? `${(contract.guarded ?? 0).toFixed(1)} of ${contract.guardHours} h` : `${formatResourceAmount(contract.delivered ?? 0, 0)} of ${formatResourceAmount(contract.units ?? 0, 0)}`} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <FactRow facts={[
          { label: 'Due in', value: timeLeft(state, contract.dueAt ?? 0) },
          { label: 'Paid so far', value: formatCredits(Math.round(contract.paid ?? 0)) },
          earlyBonus(state, contract) > 0 && { label: 'Extra if soon', value: `${formatCredits(earlyBonus(state, contract))} for ${timeLeft(state, (contract.takenAt ?? 0) + contract.dueHours * 1_800_000)}` },
          { label: 'Whole job', value: formatCredits(Math.round(contractWorth(contract))) },
          !!fleetName && { label: 'Fleet', value: fleetName },
        ]} />
        <ActionButton size="sm" tone="ghost" onClick={() => run(() => drop(contract.id), 'Contract dropped.')}>Drop contract</ActionButton>
      </div>
    </PathItem>
  );
}

function OfferCard({ offer }: { offer: Contract }) {
  const { state, run } = usePaths();
  const accept = useGameStore(s => s.acceptContract);
  const most = maxContracts(state);
  const full = openContracts(state).length >= most;
  const guard = offer.kind === 'protect';
  const source = offer.kind === 'supply' ? supplySource(state, offer) : null;
  const margin = guard || offer.kind === 'supply' ? null : orderMargin(state, offer);
  const market = state.systems.market.prices[offer.resourceId ?? ''] ?? 0;
  const action = full
    ? <span className="font-ui text-ui-xs text-amber-200">{most} contracts at once at most</span>
    : guard || offer.kind === 'supply'
      ? <SendOnContract contract={offer} taken={false} />
      : <ActionButton size="sm" tone="solid" onClick={() => run(() => accept(offer.id, null), 'Order taken.')}>Take order</ActionButton>;
  return (
    <PathItem art={<ContractArt contract={offer} />} title={contractTitle(state, offer)} detail={`${contractPayer(state, offer)} · ${placeText(state, offer.systemId)}`} action={action}>
      <FactRow facts={guard ? [
        { label: 'Pays', value: `${formatCredits(offer.payPerHour ?? 0)}/h`, tone: 'text-emerald-300' },
        { label: 'At the end', value: formatCredits(offer.bonus ?? 0) },
        { label: 'Guard for', value: `${offer.guardHours} h` },
        { label: 'Needs rating', value: offer.minRating ?? 0 },
        { label: 'Finish within', value: `${offer.dueHours} h` },
      ] : [
        { label: 'Pays', value: formatCredits(Math.round(contractWorth(offer))), tone: 'text-emerald-300' },
        { label: 'Each', value: formatCredits(offer.unitPrice ?? 0) },
        offer.kind === 'supply'
          ? { label: 'Cheapest source', value: source ? `${systemName(state, source.systemId)} · ${formatCredits(source.price)}${source.fromStock ? ' · in stock' : ''}` : 'None charted' }
          : { label: 'Market average', value: formatCredits(market) },
        !!margin && { label: 'Inputs to buy', value: formatCredits(Math.ceil(margin.cost)) },
        !!margin && { label: 'Profit if built', value: `${margin.profit < 0 ? '−' : '+'}${formatCredits(Math.abs(Math.round(margin.profit)))}`, tone: margin.profit < 0 ? 'text-amber-300' : 'text-emerald-300' },
        { label: 'Deliver within', value: `${offer.dueHours} h` },
        earlyBonus(state, offer) > 0 && { label: `Extra within ${Math.floor(offer.dueHours / 2)} h`, value: formatCredits(earlyBonus(state, offer)), tone: 'text-emerald-300' },
      ]} />
    </PathItem>
  );
}

/** <summary>Contracts taken and on offer, for all four paths.</summary> */
export function ContractsTab() {
  const { state } = usePaths();
  const open = openContracts(state);
  const offers = contractOffers(state);
  return (
    <>
      <DetailSection title="Yours" trailing={`${open.length} of ${maxContracts(state)}`}>
        {open.length === 0 ? <QuietNote>No contracts taken.</QuietNote> : open.map(contract => <OpenContract key={contract.id} contract={contract} />)}
      </DetailSection>
      {KINDS.filter(kind => contractsOpen(state, kind)).map(kind => {
        const list = offers.filter(offer => offer.kind === kind);
        return (
          <DetailSection key={kind} title={CONTRACT_NAME[kind]} trailing={`New offers in ${timeLeft(state, offersChangeAt(state.lastUpdatedAt))}`}>
            {list.length === 0 ? <QuietNote>No offers right now.</QuietNote> : list.map(offer => <OfferCard key={offer.id} offer={offer} />)}
          </DetailSection>
        );
      })}
      {(['protection', 'supply', 'bulk', 'tech'] as const).filter(unlock => !(unlock === 'supply' ? contractsOpen(state, unlock) : rankOpens(state, unlock))).map(unlock => <LockedPart key={unlock} unlock={unlock} />)}
    </>
  );
}
