import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { Blueprint, GameState, ManufacturingRecipeDefinition } from '@/types/game.types';
import { MANUFACTURING_RECIPES, RECIPE_ORDER } from '@/game/systems/manufacturing/manufacturing.config';
import { getManufacturingSpeedMultiplier } from '@/game/systems/manufacturing/manufacturing.logic';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_QUEUE_LIMIT, resourceName } from '@/ui/features/industry/industryFormat';
import { PillChoice, QuietNote, RosterRow, RosterRowButton, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, NumberField, cx, formatCountdown } from '@/ui/primitives';

type RecipeFilter = 'all' | 'component' | 'module' | 'ship' | 't2';

const FILTERS: ReadonlyArray<{ value: RecipeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'component', label: 'Parts' },
  { value: 'module', label: 'Modules' },
  { value: 'ship', label: 'Hulls' },
  { value: 't2', label: 'Tech II' },
];

const CATEGORY_LABEL: Record<ManufacturingRecipeDefinition['category'], string> = {
  component: 'Part',
  module: 'Module',
  ship: 'Hull',
  ammo: 'Ammo',
};

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

function matchesFilter(recipe: ManufacturingRecipeDefinition, filter: RecipeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 't2') return !!recipe.isTech2;
  if (recipe.isTech2) return false;
  if (filter === 'module') return recipe.category === 'module' || recipe.category === 'ammo';
  return recipe.category === filter;
}

function maxRuns(recipe: ManufacturingRecipeDefinition, state: GameState): number {
  return Object.entries(recipe.inputs).reduce(
    (lowest, [resourceId, amount]) => Math.min(lowest, Math.floor((state.resources[resourceId] ?? 0) / amount)),
    Number.POSITIVE_INFINITY,
  );
}

function usableCopies(recipeId: string, state: GameState): Blueprint[] {
  return state.systems.manufacturing.blueprints.filter(blueprint =>
    blueprint.itemId === recipeId && blueprint.type === 'copy' && blueprint.tier === 2 && !blueprint.isLocked && (blueprint.copiesRemaining === null || blueprint.copiesRemaining > 0),
  );
}

function RecipeDetail({ recipe, state, runsAvailable }: { recipe: ManufacturingRecipeDefinition; state: GameState; runsAvailable: number }) {
  const queue = useGameStore(s => s.queueManufacturing);
  const queueWithCopy = useGameStore(s => s.queueManufacturingWithBpc);
  const copies = recipe.isTech2 ? usableCopies(recipe.id, state) : [];
  const [copyId, setCopyId] = useState(copies[0]?.id ?? '');
  const selectedCopy = copies.find(copy => copy.id === copyId) ?? null;
  const copyLimit = selectedCopy && selectedCopy.copiesRemaining !== null ? selectedCopy.copiesRemaining : Number.POSITIVE_INFINITY;
  const limit = Math.max(0, Math.min(runsAvailable, copyLimit, 999));
  const [quantity, setQuantity] = useState(Math.min(1, limit) || 1);
  const skill = recipe.requiredSkill;
  const skillLevel = skill ? state.systems.skills.levels[skill.skillId] ?? 0 : 0;
  const skillMissing = !!skill && skillLevel < skill.minLevel;
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queueFull = state.systems.manufacturing.queue.length >= MANUFACTURING_QUEUE_LIMIT;
  const speed = getManufacturingSpeedMultiplier(state);

  const blocker = !hasHq
    ? 'Pick a home station first.'
    : skillMissing && skill
      ? `Needs ${SKILL_DEFINITIONS[skill.skillId]?.name ?? skill.skillId} ${ROMAN[skill.minLevel] ?? skill.minLevel}.`
      : recipe.isTech2 && !selectedCopy
        ? 'Needs a Tech II blueprint copy. Research the Tech I blueprint to level 5, then copy the Tech II original.'
        : queueFull
          ? `The factory queue is full (${MANUFACTURING_QUEUE_LIMIT} jobs).`
          : quantity > limit
            ? 'Not enough materials for that many.'
            : null;

  const start = () => {
    if (blocker) return;
    if (recipe.isTech2 && selectedCopy) queueWithCopy(recipe.id, quantity, selectedCopy.id);
    else queue(recipe.id, quantity);
  };

  return (
    <div className="flex flex-col gap-3 border-t border-surface-600/40 px-3.5 pb-4 pt-3">
      <p className="font-ui text-ui-xs text-ink-muted">{recipe.description}</p>
      <dl className="flex flex-col gap-1 font-ui text-ui-xs">
        {Object.entries(recipe.inputs).map(([resourceId, amount]) => {
          const have = state.resources[resourceId] ?? 0;
          const need = amount * quantity;
          return (
            <div key={resourceId} className="flex items-baseline gap-2">
              <dt className="min-w-0 flex-1 truncate text-ink">{resourceName(resourceId)}</dt>
              <dd className="font-num text-ink-muted">need <span className="text-ink">{formatResourceAmount(need, 0)}</span> · have <span className={have >= need ? 'text-ink' : 'text-amber-300'}>{formatResourceAmount(have, 0)}</span></dd>
            </div>
          );
        })}
      </dl>
      <p className="font-ui text-ui-xs text-ink-muted">
        Makes {Object.entries(recipe.outputs).map(([id, amount]) => `${amount * quantity} ${resourceName(id)}`).join(', ')} in{' '}
        <span className="font-num text-ink">{formatCountdown((recipe.timeCost * quantity) / speed)}</span>
      </p>
      {recipe.isTech2 && copies.length > 0 && (
        <SelectField
          label={`Blueprint copy for ${recipe.name}`}
          value={copyId}
          options={copies.map(copy => ({ value: copy.id, label: copy.copiesRemaining === null ? 'Copy · unlimited runs' : `Copy · ${copy.copiesRemaining} runs left` }))}
          onChange={setCopyId}
          className="self-start"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {[1, 5, 10, 25].map(preset => (
          <ActionButton key={preset} size="sm" tone={quantity === preset ? 'primary' : 'ghost'} onClick={() => setQuantity(preset)}>{preset}</ActionButton>
        ))}
        <ActionButton size="sm" tone="ghost" disabled={limit < 1} onClick={() => setQuantity(Math.max(1, limit))}>Max {limit > 0 ? limit : ''}</ActionButton>
        <NumberField label={`How many ${recipe.name}`} value={quantity} min={1} onCommit={setQuantity} className="w-20" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton tone="primary" disabled={!!blocker} onClick={start}>Queue {quantity}</ActionButton>
        {blocker && <span className="font-ui text-ui-xs text-amber-300">{blocker}</span>}
      </div>
    </div>
  );
}

/** <summary>The Recipes tab of Industry: every recipe with what it needs, how many you can make and a way to queue it.</summary> */
export function RecipesView() {
  const state = useGameStore(s => s.state);
  const [filter, setFilter] = useState<RecipeFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  if (!state.unlocks['system-manufacturing']) {
    return <QuietNote>Recipes open up once the factory is unlocked with the Industry skill.</QuietNote>;
  }

  const recipes = RECIPE_ORDER.map(id => MANUFACTURING_RECIPES[id]).filter((recipe): recipe is ManufacturingRecipeDefinition => !!recipe && matchesFilter(recipe, filter));
  const speed = getManufacturingSpeedMultiplier(state);

  return (
    <div className="flex flex-col gap-3">
      <PillChoice label="Recipe type" options={FILTERS} value={filter} onChange={setFilter} />
      {recipes.length === 0 && <QuietNote>No recipes of this type.</QuietNote>}
      <div className="flex flex-col gap-2">
        {recipes.map(recipe => {
          const runs = maxRuns(recipe, state);
          const runsAvailable = Number.isFinite(runs) ? runs : 0;
          const skill = recipe.requiredSkill;
          const locked = !!skill && (state.systems.skills.levels[skill.skillId] ?? 0) < skill.minLevel;
          const needsCopy = !!recipe.isTech2 && usableCopies(recipe.id, state).length === 0;
          const ready = runsAvailable > 0 && !locked && !needsCopy;
          const expanded = openId === recipe.id;
          return (
            <RosterRow key={recipe.id} expanded={expanded}>
              <RosterRowButton expanded={expanded} onToggle={() => setOpenId(expanded ? null : recipe.id)}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-ui-sm font-semibold text-ink-strong">{recipe.name}</span>
                    <span className="shrink-0 text-ui-2xs text-ink-subtle">{recipe.isTech2 ? 'Tech II · ' : ''}{CATEGORY_LABEL[recipe.category]}</span>
                  </span>
                  <span className="truncate text-ui-xs text-ink-muted">
                    {locked && skill
                      ? `Needs ${SKILL_DEFINITIONS[skill.skillId]?.name ?? skill.skillId} ${ROMAN[skill.minLevel] ?? skill.minLevel}`
                      : needsCopy
                        ? 'Needs a blueprint copy'
                        : runsAvailable > 0
                          ? `Materials for ${runsAvailable}`
                          : 'Missing materials'}
                    {' · '}{formatCountdown(recipe.timeCost / speed)} each
                  </span>
                </span>
                <span className={cx('shrink-0 font-num text-ui-xs', ready ? 'text-emerald-300' : 'text-ink-subtle')}>{ready ? `×${runsAvailable}` : '—'}</span>
              </RosterRowButton>
              {expanded && <RecipeDetail recipe={recipe} state={state} runsAvailable={runsAvailable} />}
            </RosterRow>
          );
        })}
      </div>
    </div>
  );
}
