import { useGameStore } from '@/stores/gameStore';
import { forecastRouteRun } from '@/game/systems/market/market.logic';
import { ROUTE_HEALTH_LABEL, routeLossCause } from '@/game/selectors/routeHealth';
import { npcOnRoute } from '@/game/selectors/npcTrade';
import { npcTrendText } from '@/ui/features/market/npcText';
import { compactNumber } from '@/ui/primitives/compare';
import { Switch, cx } from '@/ui/primitives';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { postStash, postTier } from '@/game/systems/factions/posts';
import type { GameState, TradeRoute, TradeRouteHealth } from '@/types/game.types';

const HEALTH_TONE: Record<TradeRouteHealth, string> = {
  healthy: 'border-emerald-400/40 text-emerald-300',
  thin: 'border-amber-400/40 text-amber-300',
  losing: 'border-rose-400/40 text-rose-300',
};

function storagePost(state: GameState, systemId: string) {
  const post = state.systems.factions.outposts?.[systemId];
  return post && postTier(post) >= 2 ? post : null;
}

/** <summary>The switches that make a route load from or unload into the storage of a corporation Depot or Outpost at either end, shown only where there is one, with what it holds of the route's good.</summary> */
export function RouteHopSwitches({ route }: { route: TradeRoute }) {
  const state = useGameStore(s => s.state);
  const setHop = useGameStore(s => s.setTradeRouteHop);
  const from = storagePost(state, route.fromSystemId);
  const to = storagePost(state, route.toSystemId);
  if (!from && !to && !route.pickFromPost && !route.dropAtPost) return null;
  const held = (post: ReturnType<typeof storagePost>) => formatResourceAmount(Math.floor(postStash(post, route.resourceId).units), 0);
  return (
    <div className="flex flex-col gap-1 font-ui text-ui-xs">
      {(from || route.pickFromPost) && (
        <label className="flex items-center gap-2 text-ink-muted">
          <span className="min-w-0 flex-1">Load from {from?.name ?? 'post'} storage <span className="text-ink-subtle">· {held(from)} stored</span></span>
          <Switch label={`Load ${route.name} from post storage`} checked={!!route.pickFromPost} onChange={next => setHop(route.id, 'pickFromPost', next)} />
        </label>
      )}
      {(to || route.dropAtPost) && (
        <label className="flex items-center gap-2 text-ink-muted">
          <span className="min-w-0 flex-1">Unload into {to?.name ?? 'post'} storage <span className="text-ink-subtle">· {held(to)} stored</span></span>
          <Switch label={`Unload ${route.name} into post storage`} checked={!!route.dropAtPost} onChange={next => setHop(route.id, 'dropAtPost', next)} />
        </label>
      )}
    </div>
  );
}

/** <summary>A route's health at current prices as a small chip, with its predicted margin, the cause when it is losing, the NPC traders on the same markets, its auto-pause switch, and its post storage switches where an end has a Depot or Outpost. A route that unloads into post storage only moves stock, so it shows that instead of a margin.</summary> */
export function RouteHealthLine({ route }: { route: TradeRoute }) {
  const state = useGameStore(s => s.state);
  const setAutoPause = useGameStore(s => s.setTradeRouteAutoPause);
  const forecast = forecastRouteRun(state, route);
  const npc = npcOnRoute(state, route);
  const health = route.dropAtPost ? undefined : forecast?.health ?? route.health;
  return (
    <div className="flex flex-col gap-1 font-ui">
      <div className="flex items-center gap-2">
        {route.dropAtPost && <span className="text-ui-xs text-ink-subtle">Stocks post storage; the leg that sells it shows the margin</span>}
        {health && (
          <span className={cx('rounded-full border px-2 py-px text-ui-xs font-semibold', HEALTH_TONE[health])}>
            {ROUTE_HEALTH_LABEL[health]}
          </span>
        )}
        {forecast && !route.dropAtPost && (
          <span className="text-ui-xs text-ink-subtle">
            next run <span className={cx('font-num', forecast.profit >= 0 ? 'text-ink-muted' : 'text-rose-300')}>{forecast.profit >= 0 ? '+' : '−'}{Math.round(Math.abs(forecast.margin) * 100)}%</span>
          </span>
        )}
        <span className="flex-1" />
        <span className="text-ui-2xs text-ink-subtle">Auto-pause</span>
        <Switch label={`Auto-pause ${route.name}`} checked={route.autoPause !== false} onChange={next => setAutoPause(route.id, next)} />
      </div>
      {route.pausedForLoss && (
        <p className="text-ui-xs text-amber-300">Paused before a losing run. {routeLossCause(state, route)} It restarts once the margin has been healthy for half an hour.</p>
      )}
      {!route.pausedForLoss && health === 'losing' && (
        <p className="text-ui-xs text-rose-300">{routeLossCause(state, route)}</p>
      )}
      {npc && (
        <p className="text-ui-xs text-ink-subtle">
          NPC traders <span className="font-num text-ink-muted">{compactNumber(npc.flowPerHour)}/h</span> of <span className="font-num">{compactNumber(npc.fullPerHour)}/h</span> · {npcTrendText(npc.trend, npc.trendUntilMs, state.lastUpdatedAt)}
        </p>
      )}
      <RouteHopSwitches route={route} />
    </div>
  );
}
