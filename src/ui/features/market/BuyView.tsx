import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { RouteSecurityFilter } from '@/types/faction.types';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getStationInSystem } from '@/game/systems/factions/faction.logic';
import { getRemotePurchaseQuote } from '@/game/systems/market/market.logic';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { MARKET_GROUPS } from '@/game/selectors/market';
import { SECURITY_LABEL, SECURITY_STATUS } from '@/ui/inspector/inspectorData';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { DetailSection, PillChoice, QuietNote, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, NumberField, StatusChip } from '@/ui/primitives';

const ROUTE_POLICIES: ReadonlyArray<{ value: RouteSecurityFilter; label: string }> = [
  { value: 'shortest', label: 'Shortest' },
  { value: 'safest', label: 'Safest' },
  { value: 'avoid-null', label: 'Avoid null-sec' },
  { value: 'avoid-low', label: 'High-sec only' },
];

const RESULT_LIMIT = 12;

/** <summary>The Buy tab of the Market: goods for sale at visited stations with a market, priced with delivery to HQ.</summary> */
export function BuyView() {
  const state = useGameStore(s => s.state);
  const buy = useGameStore(s => s.buyResourceFromSystem);
  const [resourceId, setResourceId] = useState('');
  const [search, setSearch] = useState('');
  const [amount, setAmount] = useState(100);
  const [policy, setPolicy] = useState<RouteSecurityFilter>('shortest');
  const [message, setMessage] = useState<string | null>(null);

  const systems = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const visited = state.galaxy.visitedSystems;
  const marketSystems = useMemo(
    () => systems.filter((system, index) => visited?.[system.id] && getStationInSystem(system, state.galaxy.seed, index)?.services.includes('market')),
    [systems, visited, state.galaxy.seed],
  );
  const listed = MARKET_GROUPS.flatMap(group => group.ids).filter((id, index, ids) => ids.indexOf(id) === index && (state.systems.market.prices[id] ?? 0) > 0);

  if (marketSystems.length === 0) {
    return <QuietNote>No markets found yet. Visit systems with a trade station to buy from them.</QuietNote>;
  }

  const needle = search.trim().toLowerCase();
  const results = marketSystems
    .flatMap(system => (resourceId ? [resourceId] : listed).map(id => {
      const name = resourceName(id);
      if (needle && !`${name} ${system.name} ${system.regionName}`.toLowerCase().includes(needle)) return null;
      const quote = getRemotePurchaseQuote(state, id, system.id, amount, policy);
      return quote ? { id, name, system, quote } : null;
    }))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((left, right) => left.quote.totalCost - right.quote.totalCost)
    .slice(0, RESULT_LIMIT);

  const credits = state.resources.credits ?? 0;
  const purchase = (id: string, systemId: string, total: number) => {
    setMessage(buy(id, systemId, amount, policy) ? `Bought ${amount} ${resourceName(id)} for ${formatCredits(total)}.` : 'That purchase did not go through.');
  };

  return (
    <div className="flex flex-col gap-5">
      <DetailSection title="Find goods">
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
        <div className="flex flex-col gap-1">
          <span className="font-ui text-ui-xs text-ink-muted">Delivery route</span>
          <PillChoice label="Delivery route" options={ROUTE_POLICIES} value={policy} onChange={setPolicy} />
        </div>
      </DetailSection>

      <DetailSection title="Cheapest offers" trailing={`${marketSystems.length} ${marketSystems.length === 1 ? 'market' : 'markets'} known`}>
        {message && <p className="font-ui text-ui-xs text-emerald-300">{message}</p>}
        {results.length === 0 ? (
          <QuietNote>No offers match.</QuietNote>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {results.map(({ id, name, system, quote }) => (
              <li key={`${id}-${system.id}`} className="flex items-center gap-3 rounded-lg border border-surface-600/50 bg-surface-900/40 px-3 py-2 font-ui">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-ui-sm font-medium text-ink-strong">{name} <span className="font-normal text-ink-muted">at {system.name}</span></span>
                  <span className="truncate text-ui-2xs text-ink-subtle">
                    {formatCredits(quote.unitPrice)} each · {quote.route && quote.route.hops > 0 ? `${quote.route.hops} jumps, delivery ${formatCredits(quote.deliverySurcharge)}` : 'no delivery cost'}
                  </span>
                </span>
                <StatusChip status={SECURITY_STATUS[system.security]}>{SECURITY_LABEL[system.security]}</StatusChip>
                <ActionButton size="sm" tone="primary" disabled={credits < quote.totalCost} onClick={() => purchase(id, system.id, quote.totalCost)}>
                  {formatCredits(quote.totalCost)}
                </ActionButton>
              </li>
            ))}
          </ul>
        )}
      </DetailSection>
    </div>
  );
}
