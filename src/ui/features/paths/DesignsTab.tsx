import { useState } from 'react';
import type { DesignTrait } from '@/types/paths.types';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { DESIGN_HULLS, DESIGN_TRAITS, TRAITS, canRemoveDesign, designBlocker, designInputs, designPrice, designedHull, designsOf, maxDesigns, traitSlots } from '@/game/paths/designs';
import { rankOpens } from '@/game/paths/ranks';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import { DetailSection } from '@/ui/features/fleets/rosterParts';
import { FactRow, LockedPart, PathItem } from '@/ui/features/paths/pathParts';
import { usePaths } from '@/ui/features/paths/pathsContext';
import { ActionButton, CompareTable, Dropdown, HullArt, cx, type CompareValueRow } from '@/ui/primitives';

const TRAIT_IDS = Object.keys(TRAITS) as DesignTrait[];

function inputsWorth(prices: Record<string, number>, inputs: Record<string, number>): number {
  return Object.entries(inputs).reduce((sum, [id, amount]) => sum + amount * (prices[id] ?? 0), 0);
}

function Drafting() {
  const { state, run } = usePaths();
  const create = useGameStore(s => s.createDesign);
  const [name, setName] = useState('');
  const [hullId, setHullId] = useState<string>('hauler');
  const [traits, setTraits] = useState<DesignTrait[]>([]);
  const slots = traitSlots(state);
  const { prices } = state.systems.market;
  const base = HULL_DEFINITIONS[hullId];
  const next = designedHull({ id: 'draft', name: name || 'Draft', hullId, traits });
  const slotText = (hull: typeof base) => `${hull.moduleSlots.high} / ${hull.moduleSlots.mid} / ${hull.moduleSlots.low}`;
  const blocker = designBlocker(state, name, hullId, traits);
  const rows: CompareValueRow[] = [
    { label: 'Sells for', format: 'isk', now: prices[base.resourceId] ?? 0, next: designPrice(state, hullId, traits, designsOf(state).length + 1), better: 'higher' },
    { label: 'Inputs worth', format: 'isk', now: inputsWorth(prices, designInputs(state, hullId, [])), next: inputsWorth(prices, designInputs(state, hullId, traits)), better: 'lower' },
    { label: 'Combat', format: 'count', now: base.baseCombatRating, next: next.baseCombatRating, better: 'higher' },
    { label: 'Cargo', format: 'multiplier', now: base.baseCargoMultiplier, next: next.baseCargoMultiplier, better: 'higher' },
    { label: 'Mining', format: 'multiplier', now: base.baseMiningBonus, next: next.baseMiningBonus, better: 'higher' },
    { label: 'Warp speed', format: 'multiplier', now: 1 + base.warpSpeedBonus, next: 1 + next.warpSpeedBonus, better: 'higher' },
    { label: 'Sensors', format: 'count', now: base.baseSensorStrength, next: next.baseSensorStrength, better: 'higher' },
    { label: 'Mount / system / frame slots', format: 'text', now: slotText(base), next: slotText(next), better: null },
  ];
  const toggle = (trait: DesignTrait) => setTraits(traits.includes(trait) ? traits.filter(id => id !== trait) : [...traits, trait].slice(-slots));
  return (
    <PathItem
      art={<HullArt shipClass={base.shipClass} width={72} />}
      title="New design"
      detail={`${DESIGN_TRAITS}${slots > DESIGN_TRAITS ? ` or ${slots}` : ''} traits. ${blocker ?? 'Ready to save.'}`}
      action={<ActionButton size="sm" tone="solid" disabled={!!blocker} title={blocker ?? undefined} onClick={() => { if (run(() => create(name, hullId, traits), `${name.trim()} can be built now.`)) { setName(''); setTraits([]); } }}>Save design</ActionButton>}
    >
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Design name" placeholder="Name" value={name} maxLength={24} onChange={event => setName(event.target.value)} className="h-8 w-48 rounded-lg border border-surface-600 bg-surface-950 px-3 font-ui text-ui-sm text-ink-strong placeholder:text-ink-subtle focus:border-cyan-400 focus:outline-none" />
        <Dropdown label="Hull" value={hullId} options={DESIGN_HULLS.map(id => ({ value: id as string, label: HULL_DEFINITIONS[id].name, trailing: formatCredits(prices[HULL_DEFINITIONS[id].resourceId] ?? 0) }))} onChange={setHullId} />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2" role="group" aria-label="Traits">
        {TRAIT_IDS.map(id => {
          const on = traits.includes(id);
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => toggle(id)} className={cx('flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-left font-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400', on ? 'border-cyan-400/60 bg-cyan-400/10' : 'border-surface-600 bg-surface-900 hover:border-slate-500')}>
              <span className="text-ui-sm font-semibold text-ink-strong">{TRAITS[id].name}</span>
              <span className="text-ui-xs text-emerald-300">{TRAITS[id].gives}</span>
              <span className="text-ui-xs text-amber-200">{TRAITS[id].costs}</span>
            </button>
          );
        })}
      </div>
      <CompareTable nowLabel={base.name} nextLabel="Design" rows={rows} />
    </PathItem>
  );
}

/** <summary>The corporation's own ship designs, and a drafting table for new ones.</summary> */
export function DesignsTab() {
  const { state, run } = usePaths();
  const remove = useGameStore(s => s.removeDesign);
  const navigate = useUiStore(s => s.navigate);
  if (!rankOpens(state, 'designs')) return <LockedPart unlock="designs" />;
  const designs = designsOf(state);
  const { prices } = state.systems.market;
  return (
    <>
      {designs.length < maxDesigns(state) && <Drafting />}
      {designs.length > 0 && (
        <DetailSection title="Yours" trailing={`${designs.length} of ${maxDesigns(state)}`}>
          {designs.map(design => {
            const flying = Object.values(state.systems.fleet.ships).filter(ship => ship.shipDefinitionId === design.id).length;
            const idle = canRemoveDesign(state, design.id);
            return (
              <PathItem key={design.id} art={<HullArt shipClass={HULL_DEFINITIONS[design.hullId].shipClass} width={72} />} title={design.name} detail={`${HULL_DEFINITIONS[design.hullId].name} · ${design.traits.map(id => TRAITS[id].name).join(', ')}`} action={<ActionButton size="sm" tone="solid" onClick={() => navigate('manufacturing', { entityType: 'resource', entityId: `recipe-ship-${design.id}`, panelSection: 'recipes' })}>Build in Industry</ActionButton>}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <FactRow facts={[
                    { label: 'Sells for', value: formatCredits(designPrice(state, design.hullId, design.traits)), tone: 'text-emerald-300' },
                    { label: 'Inputs worth', value: formatCredits(Math.round(inputsWorth(prices, designInputs(state, design.hullId, design.traits)))) },
                    { label: 'In stock', value: Math.floor(state.resources[`ship-${design.id}`] ?? 0) },
                    { label: 'Flying', value: flying },
                    { label: 'Sold', value: design.sold },
                  ]} />
                  <ActionButton size="sm" tone="ghost" disabled={!idle} title={idle ? undefined : 'Ships of it are flying, in stock or being built'} onClick={() => run(() => remove(design.id), 'Design removed.')}>Remove</ActionButton>
                </div>
              </PathItem>
            );
          })}
        </DetailSection>
      )}
    </>
  );
}
