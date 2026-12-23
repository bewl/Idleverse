import type { TradeRouteStatus } from '@/game/selectors/trade';
import type { Status } from '@/ui/primitives/status';

/** <summary>The dot and the words for what a trade route is doing or waiting for.</summary> */
export const ROUTE_STATUS: Record<TradeRouteStatus, { dot: Status; text: string }> = {
  paused: { dot: 'idle', text: 'Paused' },
  'paused-loss': { dot: 'pending', text: 'Paused before a losing run' },
  'no-fleet': { dot: 'danger', text: 'Its fleet is gone' },
  positioning: { dot: 'pending', text: 'Flying to the buy system' },
  hauling: { dot: 'active', text: 'Hauling cargo' },
  returning: { dot: 'queued', text: 'Heading back for more' },
  'sold-out': { dot: 'pending', text: 'Waiting for the market to restock' },
  'no-goods': { dot: 'pending', text: 'Waiting for goods at HQ' },
  'short-on-isk': { dot: 'pending', text: 'Waiting for marks to buy' },
  loading: { dot: 'active', text: 'Loading cargo' },
  'waiting-prices': { dot: 'pending', text: 'Waiting: a round would earn under 5%' },
  building: { dot: 'active', text: 'Waiting for the factory' },
  'closed-region': { dot: 'danger', text: 'Waiting: Open war closes the region to trade' },
  'post-down': { dot: 'danger', text: 'Waiting: its post is damaged or gone' },
  'storage-empty': { dot: 'pending', text: 'Waiting for goods in post storage' },
  'storage-full': { dot: 'pending', text: 'Waiting for room in post storage' },
};
