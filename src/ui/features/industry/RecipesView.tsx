import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { GameState, ManufacturingRecipeDefinition } from '@/types/game.types';
import { MANUFACTURING_RECIPES, RECIPE_ORDER } from '@/game/systems/manufacturing/manufacturing.config';
import { copyRunsLeft, jobSeconds, unitsMade, usableCopies } from '@/game/systems/manufacturing/manufacturing.logic';
import { jobExtras } from '@/game/tree/industrialistRules';
import { meets } from '@/game/licences/licences.logic';
import { needsLicence } from '@/game/selectors/licences';
import { BuyLicenceButton, LicenceGate } from '@/ui/features/licences/LicenceGate';
import { formatResourceAmount } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_QUEUE_LIMIT, resourceName } from '@/ui/features/industry/industryFormat';
import { PillChoice, QuietNote, RosterRow, RosterRowButton, SelectField } from '@/ui/features/fleets/rosterParts';
import { ActionButton, GoodArt, NumberField, cx, formatCountdown } from '@/ui/primitives';

type RecipeFilter = 'all' | 'component' | 'module' | 'ship' | 't2';

const FILTERS: ReadonlyArray<{ value: RecipeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'component', label: 'Parts' },
  { value: 'module', label: 'Modules' },
  { value: 'ship', label: 'Hulls' },
  { value: 't2', label: 'Advanced' },
];

const CATEGORY_LABEL: Record<ManufacturingRecipeDefinition['category'], string> = {
  component: 'Part',
  module: 'Module',
  ship: 'Hull',
  ammo: 'Ammo',
};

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

function RecipeDetail({ recipe, state, runsAvailable }: { recipe: ManufacturingRecipeDefinition; state: GameState; runsAvailable: number }) {
  const queue = useGameStore(s => s.queueManufacturing);
  const queueWithCopy = useGameStore(s => s.queueManufacturingWithBpc);
  const copies = recipe.isTech2 ? usableCopies(state, recipe.id) : [];
  const [copyId, setCopyId] = useState(copies[0]?.id ?? '');
  const selectedCopy = copies.find(copy => copy.id === copyId) ?? null;
  const copyLimit = selectedCopy ? copyRunsLeft(state, selectedCopy) : Number.POSITIVE_INFINITY;
  const limit = Math.max(0, Math.min(runsAvailable, copyLimit, 999));
  const [quantity, setQuantity] = useState(Math.min(1, limit) || 1);
  const licence = recipe.requiredLicence;
  const licenceMissing = !meets(state, licence);
  const hasHq = !!state.systems.factions.homeStationId && !!state.systems.factions.homeStationSystemId;
  const queueFull = state.systems.manufacturing.queue.length >= MANUFACTURING_QUEUE_LIMIT;
  const extras = Object.entries(jobExtras(state, recipe, quantity));

  const blocker = !hasHq
    ? 'Pick a home station first.'
    : licenceMissing && licence
      ? `${needsLicence(licence)}.`
      : recipe.isTech2 && !selectedCopy
        ? 'Needs an Advanced blueprint copy. Research the Standard blueprint to level 5, then copy the Advanced original.'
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
      <dl className="flex flex-col gap-1 font-ui text-ui-sm">
        {Object.entries(recipe.inputs).map(([resourceId, amount]) => {
          const have = state.resources[resourceId] ?? 0;
          const need = amount * quantity;
          return (
            <div key={resourceId} className="flex items-center gap-2">
              <GoodArt resourceId={resourceId} size={26} />
              <dt className="min-w-0 flex-1 truncate text-ink">{resourceName(resourceId)}</dt>
              <dd className="font-num text-ink-muted">need <span className="text-ink">{formatResourceAmount(need, 0)}</span> · have <span className={have >= need ? 'text-ink' : 'text-amber-300'}>{formatResourceAmount(have, 0)}</span></dd>
            </div>
          );
        })}
      </dl>
      <p className="font-ui text-ui-xs text-ink-muted">
        Makes {Object.entries(recipe.outputs).map(([id, amount]) => `${amount * quantity} ${resourceName(id)}`).join(', ')} in{' '}
        <span className="font-num text-ink">{formatCountdown(jobSeconds(state, recipe.id, quantity))}</span>
        {extras.length > 0 && `. Your bonuses add about ${extras.map(([id, amount]) => `${Math.round(amount * 10) / 10} ${resourceName(id)}`).join(', ')}`}
      </p>
      {recipe.isTech2 && copies.length > 0 && (
        <SelectField
          label={`Blueprint copy for ${recipe.name}`}
          value={copyId}
          options={copies.map(copy => ({ value: copy.id, label: copy.type === 'original' ? 'Original · unlimited runs' : copy.copiesRemaining === null ? 'Copy · unlimited runs' : `Copy · ${copyRunsLeft(state, copy)} runs left` }))}
          onChange={setCopyId}
          className="self-start"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {unitsMade(recipe.id, 1) > 1 && <span className="font-ui text-ui-xs text-ink-muted">Batches of {unitsMade(recipe.id, 1)}</span>}
        {[1, 5, 10, 25].map(preset => (
          <ActionButton key={preset} size="sm" tone={quantity === preset ? 'primary' : 'ghost'} onClick={() => setQuantity(preset)}>{preset}</ActionButton>
        ))}
        <ActionButton size="sm" tone="ghost" disabled={limit < 1} onClick={() => setQuantity(Math.max(1, limit))}>Max {limit > 0 ? limit : ''}</ActionButton>
        <NumberField label={unitsMade(recipe.id, 1) > 1 ? `Batches of ${unitsMade(recipe.id, 1)} ${recipe.name}` : `How many ${recipe.name}`} value={quantity} min={1} onCommit={setQuantity} className="w-20" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton tone="solid" size="lg" disabled={!!blocker} onClick={start}>Queue {formatResourceAmount(unitsMade(recipe.id, quantity), 0)}</ActionButton>
        {blocker && <span className="font-ui text-ui-xs text-amber-300">{blocker}</span>}
        {licenceMissing && licence && <BuyLicenceButton id={licence.id} />}
      </div>
    </div>
  );
}

function scrollToRecipe(row: HTMLDivElement | null) {
  row?.scrollIntoView({ block: 'start' });
}

/** <summary>The Recipes tab of Industry: every recipe with what it needs, how many you can make and a way to queue it.</summary>
 * <param name="startOpen">The recipe to show open and scrolled into view, or null for none.</param> */
export function RecipesView({ startOpen = null }: { startOpen?: string | null }) {
  const state = useGameStore(s => s.state);
  const [filter, setFilter] = useState<RecipeFilter>((startOpen && MANUFACTURING_RECIPES[startOpen]?.category === 'ship') ? 'ship' : 'all');
  const [openId, setOpenId] = useState<string | null>(startOpen);

  if (!state.unlocks['system-manufacturing']) {
    return <LicenceGate id="factory">The factory builds parts, modules and hulls.</LicenceGate>;
  }

  const recipes = RECIPE_ORDER.map(id => MANUFACTURING_RECIPES[id]).filter((recipe): recipe is ManufacturingRecipeDefinition => !!recipe && matchesFilter(recipe, filter));

  return (
    <div className="flex flex-col gap-3">
      <PillChoice label="Recipe type" options={FILTERS} value={filter} onChange={setFilter} />
      {recipes.length === 0 && <QuietNote>No recipes of this type.</QuietNote>}
      <div className="flex flex-col gap-[7px]">
        {recipes.map(recipe => {
          const runs = maxRuns(recipe, state);
          const runsAvailable = Number.isFinite(runs) ? runs : 0;
          const licence = recipe.requiredLicence;
          const locked = !meets(state, licence);
          const needsCopy = !!recipe.isTech2 && usableCopies(state, recipe.id).length === 0;
          const ready = runsAvailable > 0 && !locked && !needsCopy;
          const expanded = openId === recipe.id;
          return (
            <div key={recipe.id} ref={recipe.id === startOpen ? scrollToRecipe : undefined}>
            <RosterRow expanded={expanded}>
              <RosterRowButton expanded={expanded} onToggle={() => setOpenId(expanded ? null : recipe.id)} art={<GoodArt resourceId={Object.keys(recipe.outputs)[0] ?? ''} size={expanded ? 72 : 46} className={ready || expanded ? undefined : 'opacity-55'} />}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-ui-base font-semibold text-ink-strong">{recipe.name}</span>
                    <span className="shrink-0 text-ui-2xs text-ink-subtle">{recipe.isTech2 ? 'Advanced · ' : ''}{CATEGORY_LABEL[recipe.category]}</span>
                  </span>
                  <span className="truncate text-ui-xs text-ink-muted">
                    {locked && licence
                      ? needsLicence(licence)
                      : needsCopy
                        ? 'Needs a blueprint copy'
                        : runsAvailable > 0
                          ? `Materials for ${formatResourceAmount(unitsMade(recipe.id, runsAvailable), 0)}`
                          : 'Missing materials'}
                    {' · '}{formatCountdown(jobSeconds(state, recipe.id, 1))} {unitsMade(recipe.id, 1) > 1 ? `per ${unitsMade(recipe.id, 1)}` : 'each'}
                  </span>
                </span>
                <span className={cx('shrink-0 font-num text-ui-xs', ready ? 'text-emerald-300' : 'text-ink-subtle')}>{ready ? `×${formatResourceAmount(unitsMade(recipe.id, runsAvailable), 0)}` : '—'}</span>
              </RosterRowButton>
              {expanded && <RecipeDetail recipe={recipe} state={state} runsAvailable={runsAvailable} />}
            </RosterRow>
            </div>
          );
        })}
      </div>
    </div>
  );
}
