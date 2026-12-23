/** <summary>The three views inside the system card's Trade tab: goods to buy, the corporation's own goods there, and trade routes.</summary> */
export type TradeView = 'buy' | 'goods' | 'routes';

/** <summary>A request to open a system's Trade tab on one view, with a good already picked when there is one.</summary> */
export interface TradeEntry {
  systemId: string;
  view: TradeView;
  good?: string;
}
