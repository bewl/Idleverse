import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { getTradeBonusMultiplier } from '@/game/systems/market/market.logic';
import { EarnTabs } from '@/ui/features/corporations/EarnTabs';
import { SellView } from '@/ui/features/market/SellView';
import { BuyView } from '@/ui/features/market/BuyView';
import { RoutesView } from '@/ui/features/market/RoutesView';
import { QuietNote } from '@/ui/features/fleets/rosterParts';
import { DockedHeader, Segmented } from '@/ui/primitives';

type MarketTab = 'sell' | 'buy' | 'routes';

const SECTION_TO_TAB: Record<string, MarketTab> = {
  listings: 'sell',
  sell: 'sell',
  buy: 'buy',
  routes: 'routes',
};

const TAB_TO_SAVED: Record<MarketTab, 'listings' | 'routes'> = { sell: 'listings', buy: 'listings', routes: 'routes' };

/** <summary>The Market panel: sell what is at HQ, buy from other systems, and run trade routes.</summary> */
export function MarketPanel() {
  const info = useGameStore(useShallow(s => ({
    unlocked: !!s.state.unlocks['system-market'],
    lifetime: Object.values(s.state.systems.market.lifetimeSold ?? {}).reduce((sum, value) => sum + value, 0),
    bonus: getTradeBonusMultiplier(s.state),
    routes: (s.state.systems.fleet.tradeRoutes ?? []).length,
  })));
  const savedTab = useUiStore(s => s.panelStates.market.activeTab);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const [tab, setTab] = useState<MarketTab>(savedTab === 'routes' ? 'routes' : 'sell');

  useEffect(() => {
    if (!focusTarget) return;
    setTab((focusTarget.panelSection && SECTION_TO_TAB[focusTarget.panelSection]) || 'sell');
    clearFocus();
  }, [focusTarget, clearFocus]);

  useEffect(() => {
    setPanelState('market', { activeTab: TAB_TO_SAVED[tab] });
  }, [tab, setPanelState]);

  const summary = info.unlocked
    ? [info.lifetime > 0 ? `${formatCredits(info.lifetime)} sold so far` : 'Nothing sold yet', info.bonus > 1.001 ? `your prices ×${info.bonus.toFixed(2)}` : null].filter(Boolean).join(' · ')
    : 'Closed';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader title="Market" summary={summary} />
      {!info.unlocked ? (
        <div className="flex flex-col gap-3 px-5 pb-6">
          <QuietNote>The market is closed.</QuietNote>
        </div>
      ) : (
        <>
          <EarnTabs active="market" />
          <div className="shrink-0 px-5 pb-3">
            <Segmented
              mode="tabs"
              label="Market sections"
              options={[
                { value: 'sell', label: 'Sell' },
                { value: 'buy', label: 'Buy' },
                { value: 'routes', label: info.routes > 0 ? `Routes ${info.routes}` : 'Routes' },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1">
            {tab === 'sell' && <SellView />}
            {tab === 'buy' && <BuyView />}
            {tab === 'routes' && <RoutesView />}
          </div>
        </>
      )}
    </div>
  );
}
