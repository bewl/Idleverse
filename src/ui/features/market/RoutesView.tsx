import { holds } from '@/game/licences/licences.logic';
import { LicenceGate } from '@/ui/features/licences/LicenceGate';
import { routeSlotsLeft } from '@/game/paths/supplyLines';
import { routeSlots } from '@/game/tree/traderRules';
import { useMemo, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { generateGalaxy } from '@/game/galaxy/galaxy.gen';
import { getLocalPrice } from '@/game/systems/market/market.logic';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MARKET_GROUPS, isRouteGroup } from '@/game/selectors/market';
import { resourceName } from '@/ui/features/industry/industryFormat';
import { SelectField, StageCard } from '@/ui/features/fleets/rosterParts';
import { ActionButton, CloseIcon, GoodArt, IconButton, NumberField, Switch, cx } from '@/ui/primitives';
import { systemById } from '@/game/galaxy/jumpGraph';
import { RouteHealthLine } from '@/ui/features/market/RouteHealthChip';
import { postTier } from '@/game/systems/factions/posts';

const EMPTY_FORM = { name: '', fleetId: '', resourceId: '', fromSystemId: '', toSystemId: '', amountPerRun: 100, pickFromPost: false, dropAtPost: false };

function RouteForm({ onDone, routeCount }: { onDone: () => void; routeCount: number }) {
  const state = useGameStore(s => s.state);
  const create = useGameStore(s => s.createTradeRoute);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const systems = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const visited = systems.filter(system => state.galaxy.visitedSystems?.[system.id]);
  const goods = MARKET_GROUPS.filter(group => isRouteGroup(group.id)).flatMap(group => group.ids).filter((id, index, ids) => ids.indexOf(id) === index && (state.systems.market.prices[id] ?? 0) > 0);
  const fleets = Object.values(state.systems.fleet.fleets);
  const storageAt = (systemId: string) => {
    const post = state.systems.factions.outposts?.[systemId];
    return post && postTier(post) >= 2 ? post : null;
  };
  const fromPost = form.fromSystemId ? storageAt(form.fromSystemId) : null;
  const toPost = form.toSystemId ? storageAt(form.toSystemId) : null;
  const pick = form.pickFromPost && !!fromPost;
  const drop = form.dropAtPost && !!toPost;
  const margin = form.resourceId && form.fromSystemId && form.toSystemId && !pick && !drop
    ? (getLocalPrice(state, form.resourceId, form.toSystemId) - getLocalPrice(state, form.resourceId, form.fromSystemId)) * form.amountPerRun
    : null;
  const ready = form.fleetId && form.resourceId && form.fromSystemId && form.toSystemId && form.amountPerRun > 0;

  const submit = () => {
    const ok = create({ ...form, pickFromPost: pick, dropAtPost: drop, name: form.name.trim() || `Route ${routeCount + 1}` });
    if (ok) onDone();
    else setError('The route could not be created. Check that every field is filled and a route slot is free.');
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-cyan-400/30 bg-cyan-400/[0.04] p-3.5">
      <input
        aria-label="Route name"
        placeholder={`Route ${routeCount + 1}`}
        value={form.name}
        maxLength={32}
        onChange={event => setForm({ ...form, name: event.target.value })}
        className="h-8 rounded-lg border border-surface-600 bg-surface-950 px-3 font-ui text-ui-sm text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <SelectField label="Fleet" value={form.fleetId} emptyLabel="Pick a fleet" options={fleets.map(fleet => ({ value: fleet.id, label: fleet.name }))} onChange={value => setForm({ ...form, fleetId: value })} />
        <SelectField label="Good" value={form.resourceId} emptyLabel="Pick a good" options={goods.map(id => ({ value: id, label: resourceName(id) }))} onChange={value => setForm({ ...form, resourceId: value })} />
        <SelectField label="Buy at" value={form.fromSystemId} emptyLabel="Buy at…" options={visited.map(system => ({ value: system.id, label: system.name }))} onChange={value => setForm({ ...form, fromSystemId: value, toSystemId: value === form.toSystemId ? '' : form.toSystemId })} />
        <SelectField label="Sell at" value={form.toSystemId} emptyLabel="Sell at…" options={visited.filter(system => system.id !== form.fromSystemId).map(system => ({ value: system.id, label: system.name }))} onChange={value => setForm({ ...form, toSystemId: value })} />
      </div>
      {fromPost && (
        <label className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
          <span className="min-w-0 flex-1">Load from {fromPost.name} storage instead of buying</span>
          <Switch label="Load from post storage" checked={form.pickFromPost} onChange={next => setForm({ ...form, pickFromPost: next })} />
        </label>
      )}
      {toPost && (
        <label className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
          <span className="min-w-0 flex-1">Unload into {toPost.name} storage instead of selling</span>
          <Switch label="Unload into post storage" checked={form.dropAtPost} onChange={next => setForm({ ...form, dropAtPost: next })} />
        </label>
      )}
      {(pick || drop) && (
        <p className="font-ui text-ui-xs text-ink-subtle">A second route can carry the stored goods on from the post, so a long trip runs as hops flown by different fleets.</p>
      )}
      <label className="flex items-center gap-2 font-ui text-ui-xs text-ink-muted">
        Amount per run
        <NumberField label="Amount per run" value={form.amountPerRun} min={1} onCommit={value => setForm({ ...form, amountPerRun: value })} />
      </label>
      {margin !== null && (
        <p className={cx('font-ui text-ui-xs', margin > 0 ? 'text-emerald-300' : 'text-amber-300')}>
          At today’s prices each run {margin > 0 ? `earns about ${formatCredits(margin)}` : 'loses money'} before travel.
        </p>
      )}
      {error && <p className="font-ui text-ui-xs text-amber-300">{error}</p>}
      <div className="flex gap-2">
        <ActionButton tone="solid" disabled={!ready} onClick={submit}>Create route</ActionButton>
        <ActionButton tone="ghost" onClick={onDone}>Cancel</ActionButton>
      </div>
    </div>
  );
}

/** <summary>The Routes tab of the Market: standing buy-here, sell-there runs flown by a fleet, opened by the Trade routes licence.</summary> */
export function RoutesView() {
  const state = useGameStore(s => s.state);
  const toggle = useGameStore(s => s.toggleTradeRoute);
  const remove = useGameStore(s => s.deleteTradeRoute);
  const [adding, setAdding] = useState(false);
  const systems = useMemo(() => generateGalaxy(state.galaxy.seed), [state.galaxy.seed]);
  const routes = state.systems.fleet.tradeRoutes ?? [];
  const maxRoutes = routeSlots(state);
  const slotsLeft = routeSlotsLeft(state);

  if (!holds(state, 'trade-routes')) {
    return <LicenceGate id="trade-routes">A route has a fleet buy a good in one system and sell it in another, over and over.</LicenceGate>;
  }

  const systemName = (id: string) => systemById(systems, id)?.name ?? id;
  const fleetName = (id: string) => state.systems.fleet.fleets[id]?.name ?? 'missing fleet';

  return (
    <div className="flex flex-col gap-4">
      <StageCard
        place="routes"
        title="Trade routes"
        tone={routes.some(route => route.enabled) ? 'active' : 'pending'}
        status={routes.length === 0 ? 'No routes yet' : `${routes.filter(route => route.enabled).length} of ${routes.length} running`}
        trailing={`${maxRoutes - slotsLeft} of ${maxRoutes} slots used`}
      >
        {adding ? (
          <RouteForm routeCount={routes.length} onDone={() => setAdding(false)} />
        ) : slotsLeft > 0 ? (
          <ActionButton tone="solid" size="lg" className="self-start" onClick={() => setAdding(true)}>New route</ActionButton>
        ) : (
          <p className="font-ui text-ui-xs text-ink-subtle">Every route slot is in use.{!holds(state, 'trade-routes', 3) && ' The next step of the Trade routes licence adds one.'}</p>
        )}
      </StageCard>
        <ul className="flex flex-col gap-[7px]">
          {routes.map(route => (
            <li key={route.id} className="flex items-center gap-3 rounded-xl bg-slate-400/[0.055] py-2.5 pl-2.5 pr-3">
              <GoodArt resourceId={route.resourceId} size={52} className={route.enabled ? undefined : 'opacity-55'} />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-3 font-ui">
                <span className="min-w-0 flex-1 truncate text-ui-base font-semibold text-ink-strong">{route.name}</span>
                <Switch label={`Run ${route.name}`} checked={route.enabled} onChange={() => toggle(route.id)} />
                <IconButton label={`Delete ${route.name}`} onClick={() => remove(route.id)}>
                  <CloseIcon />
                </IconButton>
              </div>
              <p className="font-ui text-ui-xs text-ink-muted">
                {formatResourceAmount(route.amountPerRun, 0)} {resourceName(route.resourceId)} from {systemName(route.fromSystemId)} to {systemName(route.toSystemId)} · {fleetName(route.fleetId)}
              </p>
              <p className="font-ui text-ui-xs text-ink-subtle">
                <span className="font-num">{route.totalRunsCompleted}</span> runs
                {route.lastRunProfit !== null && <> · last run <span className={cx('font-num', route.lastRunProfit >= 0 ? 'text-emerald-300' : 'text-amber-300')}>{route.lastRunProfit >= 0 ? '+' : '−'}{formatCredits(Math.abs(route.lastRunProfit))}</span></>}
                {route.inTransit > 0 && <> · carrying <span className="font-num">{formatResourceAmount(route.inTransit, 0)}</span></>}
              </p>
              <RouteHealthLine route={route} />
              </div>
            </li>
          ))}
        </ul>
    </div>
  );
}
