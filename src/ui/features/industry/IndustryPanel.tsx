import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { ProductionLines } from '@/ui/features/industry/ProductionLines';
import { RecipesView } from '@/ui/features/industry/RecipesView';
import { BlueprintsView } from '@/ui/features/industry/BlueprintsView';
import { ActionButton, DockedHeader, Segmented } from '@/ui/primitives';

type IndustryTab = 'lines' | 'recipes' | 'blueprints';

const SECTION_TO_TAB: Record<string, IndustryTab> = {
  jobs: 'lines',
  lines: 'lines',
  recipes: 'recipes',
  blueprints: 'blueprints',
};

function lineState(unlocked: boolean, busy: boolean): string | null {
  if (!unlocked) return null;
  return busy ? 'busy' : 'idle';
}

/** <summary>The Industry panel: refinery and factory lines, every recipe, and the blueprint lab.</summary> */
export function IndustryPanel() {
  const status = useGameStore(useShallow(s => ({
    refinery: lineState(!!s.state.unlocks['system-reprocessing'], s.state.systems.reprocessing.queue.length > 0),
    factory: lineState(!!s.state.unlocks['system-manufacturing'], s.state.systems.manufacturing.queue.length > 0),
    lab: s.state.systems.manufacturing.researchJobs.length + s.state.systems.manufacturing.copyJobs.length,
    miningUnlocked: !!s.state.unlocks['system-mining'],
  })));
  const savedTab = useUiStore(s => s.panelStates.manufacturing.tab);
  const setPanelState = useUiStore(s => s.setPanelState);
  const focusTarget = useUiStore(s => s.focusTarget);
  const clearFocus = useUiStore(s => s.clearFocus);
  const navigate = useUiStore(s => s.navigate);
  const activePanel = useUiStore(s => s.activePanel);
  const [tab, setTab] = useState<IndustryTab>(activePanel === 'reprocessing' ? 'lines' : (savedTab && SECTION_TO_TAB[savedTab]) || 'lines');

  const [recipeId, setRecipeId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusTarget) return;
    const next = focusTarget.panelSection ? SECTION_TO_TAB[focusTarget.panelSection] : undefined;
    setTab(next ?? 'lines');
    setRecipeId(next === 'recipes' && focusTarget.entityType === 'resource' ? focusTarget.entityId : null);
    clearFocus();
  }, [focusTarget, clearFocus]);

  useEffect(() => {
    setPanelState('manufacturing', { tab });
  }, [tab, setPanelState]);

  const summary = [
    status.refinery ? `Refinery ${status.refinery}` : null,
    status.factory ? `factory ${status.factory}` : null,
    status.lab > 0 ? `${status.lab} in the lab` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DockedHeader
        title="Industry"
        summary={summary || 'Refine ore and build parts, modules and hulls'}
        actions={status.miningUnlocked ? <ActionButton size="sm" tone="quiet" onClick={() => navigate('mining')}>Mining</ActionButton> : undefined}
      />
      <div className="shrink-0 px-5 pb-3">
        <Segmented
          mode="tabs"
          label="Industry sections"
          options={[
            { value: 'lines', label: 'Lines' },
            { value: 'recipes', label: 'Recipes' },
            { value: 'blueprints', label: status.lab > 0 ? `Blueprints ${status.lab}` : 'Blueprints' },
          ]}
          value={tab}
          onChange={next => { setTab(next); setRecipeId(null); }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1">
        {tab === 'lines' && <ProductionLines onOpenRecipes={() => setTab('recipes')} />}
        {tab === 'recipes' && <RecipesView key={recipeId ?? 'all'} startOpen={recipeId} />}
        {tab === 'blueprints' && <BlueprintsView />}
      </div>
    </div>
  );
}
