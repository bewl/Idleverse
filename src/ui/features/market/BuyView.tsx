import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getPurchaseQuote } from '@/game/systems/market/market.logic';
import { quoteCourier } from '@/game/systems/market/freight.logic';
import { hangarSystemId } from '@/game/systems/market/stationGoods';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { MARKET_GROUPS, marketGroupOf, type MarketGroup } from '@/game/selectors/market';
import { SECURITY_LABEL, SECURITY_STATUS } from '@/ui/inspector/inspectorData';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { StationGoodsList } from '@/ui/features/market/StationGoodsList';
import { DetailSection, PillChoice, QuietNote, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, GoodArt, NumberField, StatusChip } from '@/ui/primitives';

const RESULT_LIMIT = 12;

type BuyFilter = MarketGroup | 'all';

const FILTERS: ReadonlyArray<{ value: BuyFilter; label: string }> = [
  { value: 'all', label: 'Everything' },
  ...MARKET_GROUPS.map(group => ({ value: group.id as BuyFilter, label: group.label })),
];

/** <summary>The Buy tab of the Market: the corporation's goods waiting at stations, and goods for sale at visited stations with a market. Bought goods wait where they are bought.</summary> */
export function BuyView() {
  const state = useGameStore(s => s.state);
  const buy = useGameStore(s => s.buyResourceFromSystem);
  const [group, setGroup] = useState<BuyFilter>('all');
  const [resourceId, setResourceId] = useState('');
  const [search, setSearch] = useState('');
  const [amount, setAmount] = useState(100);
  const [message, setMessage] = useState<string | null>(null);

  const systems = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const visited = state.galaxy.visitedSystems;
  const marketSystems = useMemo(
    () => systems.filter((system, index) => visited?.[system.id] && getStationInSystem(system, state.galaxy.seed, index)?.services.includes('market')),
    [systems, visited, state.galaxy.seed],
  );
  const listed = MARKET_GROUPS.filter(entry => group === 'all' || entry.id === group).flatMap(entry => entry.ids).filter((id, index, ids) => ids.indexOf(id) === index && (state.systems.market.prices[id] ?? 0) > 0);

  if (marketSystems.length === 0) {
    return <QuietNote>No markets found yet. Visit systems with a trade station to buy from them.</QuietNote>;
  }

  const hqSystemId = hangarSystemId(state);
  const needle = search.trim().toLowerCase();
  const listedOnce = new Set<string>();
  const results = marketSystems
    .flatMap(system => (resourceId ? [resourceId] : listed).map(id => {
      const name = resourceName(id);
      if (needle && !`${name} ${system.name} ${system.regionName}`.toLowerCase().includes(needle)) return null;
      const quote = getPurchaseQuote(state, id, system.id, amount);
      return quote ? { id, name, system, quote } : null;
    }))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((left, right) => left.quote.totalCost - right.quote.totalCost)
    .filter(entry => {
      if (resourceId) return true;
      if (listedOnce.has(entry.id)) return false;
      listedOnce.add(entry.id);
      return true;
    })
    .slice(0, resourceId || group === 'all' ? RESULT_LIMIT : undefined)
    .map(entry => ({ ...entry, courier: quoteCourier(state, entry.system.id, hqSystemId, entry.quote.totalCost) }));

  const credits = state.resources.credits ?? 0;
  const purchase = (id: string, systemId: string, systemName: string, total: number) => {
    const where = systemId === hqSystemId ? 'It is in your hangar.' : `It waits at ${systemName}.`;
    setMessage(buy(id, systemId, amount) ? `Bought ${amount.toLocaleString()} ${resourceName(id)} for ${formatCredits(total)}. ${where}` : 'That purchase did not go through.');
  };

  return (
    <div className="flex flex-col gap-5">
      <StationGoodsList />
      <DetailSection title="Find goods">
        <PillChoice
          label="Kind of goods"
          options={FILTERS}
          value={group}
          onChange={next => {
            setGroup(next);
            if (next !== 'all' && resourceId && marketGroupOf(resourceId) !== next) setResourceId('');
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            label="Good to buy"
            value={resourceId}
            emptyLabel="Any good"
            options={listed.map(id => ({ value: id, label: resourceName(id) }))}
            onChange={setResourceId}
          />
          <input
            type="search"
            aria-label="Search goods, systems or regions"
            placeholder="Search systems or regions"
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="h-8 min-w-0 flex-1 rounded-lg border border-surface-600 bg-surface-950 px-3 font-ui text-ui-xs text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
          Amount
          <NumberField label="Amount to buy" value={amount} min={1} onCommit={setAmount} />
        </label>
      </DetailSection>

      <DetailSection title={resourceId ? 'Cheapest markets' : 'Cheapest offer for each good'} trailing={`${marketSystems.length} ${marketSystems.length === 1 ? 'market' : 'markets'} known`}>
        {message && <p className="font-ui text-ui-xs text-emerald-300">{message}</p>}
        {results.length === 0 ? (
          <QuietNote>No offers match.</QuietNote>
        ) : (
          <ul className="flex flex-col gap-[7px]">
            {results.map(({ id, name, system, quote, courier }) => (
              <li key={`${id}-${system.id}`} className="flex min-h-[62px] items-center gap-3 rounded-xl bg-slate-400/[0.055] py-1.5 pl-2.5 pr-3 font-ui transition-colors hover:bg-slate-400/10">
                <GoodArt resourceId={id} size={46} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-ui-base font-semibold text-ink-strong">{name} <span className="font-normal text-ink-muted">at {system.name}</span></span>
                    <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>
                  </span>
                  <span className="truncate text-ui-xs text-ink-muted">
                    {formatCredits(quote.unitPrice)} each · {system.id === hqSystemId ? 'at HQ' : courier ? `${courier.route.hops} ${courier.route.hops === 1 ? 'jump' : 'jumps'} to HQ · courier ${formatCredits(courier.fee)}` : 'no route to HQ'}
                  </span>
                </span>
                <ActionButton tone="solid" disabled={credits < quote.totalCost} onClick={() => purchase(id, system.id, system.name, quote.totalCost)}>
                  Buy · {formatCredits(quote.totalCost)}
                </ActionButton>
              </li>
            ))}
          </ul>
        )}
      </DetailSection>
    </div>
  );
}
