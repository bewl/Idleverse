import type { GameState } from '@/types/game.types';
import { ORE_IDS, RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { SKILL_DEFINITIONS } from '@/game/systems/skills/skills.config';
import { projectedSkillLevels, prerequisitesMetBy } from '@/game/systems/skills/skills.logic';
import { skillTrainingSeconds } from '@/game/balance/constants';
import { rankManufacturingOptions, rankRefiningOptions } from '@/game/selectors/industry';
import { selectMarketListings } from '@/game/selectors/market';
import { suggestUnlockSkills } from '@/game/selectors/skills';

/** <summary>ISK held plus what everything stocked at HQ would sell for at today's prices.</summary> */
export function computeNetWorth(state: GameState): number {
  const stock = selectMarketListings(state).reduce((sum, listing) => sum + listing.value, 0);
  return (state.resources.credits ?? 0) + stock;
}

/** <summary>How fast net worth grows right now: ISK earned per second plus the sale value of goods produced per second.</summary>
 * <param name="rates">Net change per second for each resource, as the resource rate hook reports it.</param> */
export function netWorthPerSecond(state: GameState, rates: Readonly<Record<string, number>>): number {
  const goods = selectMarketListings(state).reduce((sum, listing) => sum + listing.unitPrice * (rates[listing.resourceId] ?? 0), 0);
  return (rates.credits ?? 0) + goods;
}

/** <summary>Sale value of the ore stocked at HQ.</summary> */
export function oreStockValue(state: GameState): number {
  const ores = new Set<string>(ORE_IDS);
  return selectMarketListings(state).filter(listing => ores.has(listing.resourceId)).reduce((sum, listing) => sum + listing.value, 0);
}

/** <summary>The next skill level worth training: a skill that opens something new, otherwise the quickest next level of a skill already started.</summary> */
export function suggestNextSkill(state: GameState): { skillId: string; level: number; seconds: number } | null {
  const unlock = suggestUnlockSkills(state, 1)[0];
  if (unlock) return { skillId: unlock, level: 1, seconds: skillTrainingSeconds(SKILL_DEFINITIONS[unlock].rank, 1) };
  const projected = projectedSkillLevels(state.systems.skills);
  const options = Object.values(SKILL_DEFINITIONS)
    .filter(def => (projected[def.id] ?? 0) > 0 && (projected[def.id] ?? 0) < 5 && prerequisitesMetBy(projected, def.id))
    .map(def => ({ skillId: def.id, level: (projected[def.id] ?? 0) + 1, seconds: skillTrainingSeconds(def.rank, (projected[def.id] ?? 0) + 1) }))
    .sort((a, b) => a.seconds - b.seconds);
  return options[0] ?? null;
}

/** <summary>One of the four HQ cards: where things stand in an area of the game and the obvious next move.</summary> */
export interface HqCard {
  id: 'command' | 'produce' | 'earn' | 'grow';
  title: string;
  line: string;
  cta: string;
  needsYou: boolean;
}

/** <summary>Builds the Command, Produce, Earn and Grow cards from the current state.</summary> */
export function buildHqCards(state: GameState): HqCard[] {
  const fleets = Object.values(state.systems.fleet.fleets);
  const ships = state.systems.fleet.ships;
  const busy = fleets.filter(fleet => fleet.fleetOrder || fleet.isScanning || fleet.shipIds.some(id => ships[id] && ships[id].activity !== 'idle'));
  const mining = fleets.filter(fleet => fleet.shipIds.some(id => ships[id]?.activity === 'mining')).length;
  const idleFleets = fleets.length - busy.length;
  const command: HqCard = {
    id: 'command',
    title: 'Command',
    line: fleets.length === 0
      ? 'No fleets yet. Assemble one from your hangar.'
      : `${fleets.length} fleet${fleets.length === 1 ? '' : 's'}, ${mining} mining${idleFleets > 0 ? `, ${idleFleets} idle` : ''}.`,
    cta: idleFleets > 0 ? 'Give orders' : 'Open Command',
    needsYou: idleFleets > 0,
  };

  const refineryOpen = !!state.unlocks['system-reprocessing'];
  const factoryOpen = !!state.unlocks['system-manufacturing'];
  const refineryIdle = refineryOpen && state.systems.reprocessing.queue.length === 0;
  const factoryIdle = factoryOpen && state.systems.manufacturing.queue.length === 0;
  const bestRefine = refineryIdle ? rankRefiningOptions(state)[0] : undefined;
  const produce: HqCard = {
    id: 'produce',
    title: 'Produce',
    line: !refineryOpen && !factoryOpen
      ? 'Train Reprocessing or Industry to start refining and building.'
      : refineryIdle && factoryIdle
        ? 'The refinery and the factory are both idle.'
        : refineryIdle
          ? 'The refinery is idle.'
          : factoryIdle
            ? 'The factory is idle.'
            : 'The refinery and factory are busy.',
    cta: refineryIdle && bestRefine ? 'Pick a refinery job' : factoryIdle ? 'Pick a build' : !refineryOpen && !factoryOpen ? 'Open skills' : 'Open Industry',
    needsYou: refineryIdle || factoryIdle,
  };

  const listings = selectMarketListings(state).filter(listing => listing.stock > 0);
  const stockValue = listings.reduce((sum, listing) => sum + listing.value, 0);
  const bestTip = listings.filter(listing => listing.vsAverage >= 0.05).sort((a, b) => b.vsAverage - a.vsAverage)[0];
  const marketOpen = !!state.unlocks['system-market'];
  const earn: HqCard = {
    id: 'earn',
    title: 'Earn',
    line: !marketOpen
      ? 'Train Trade to sell what you mine.'
      : stockValue <= 0
        ? 'Nothing waiting to sell at HQ.'
        : `Goods worth ${formatCredits(stockValue)} are waiting at HQ.${bestTip ? ` One is ${Math.round(bestTip.vsAverage * 100)}% above average.` : ''}`,
    cta: marketOpen ? 'Open Market' : 'Open skills',
    needsYou: false,
  };

  const skills = state.systems.skills;
  const next = !skills.activeSkillId ? suggestNextSkill(state) : null;
  const activeName = skills.activeSkillId ? SKILL_DEFINITIONS[skills.activeSkillId]?.name : null;
  const freeSlots = state.systems.manufacturing.researchJobs.length + state.systems.manufacturing.copyJobs.length === 0 && factoryOpen;
  const grow: HqCard = {
    id: 'grow',
    title: 'Grow',
    line: activeName
      ? `${activeName} is training.${freeSlots ? ' The lab is free.' : ''}`
      : 'No skill is training.',
    cta: next ? `Train ${SKILL_DEFINITIONS[next.skillId].name}` : 'Open skills',
    needsYou: !skills.activeSkillId,
  };

  return [command, produce, earn, grow];
}

/** <summary>A suggested action on returning from a break, with what it will do.</summary> */
export type ReturnPlanItem =
  | { id: 'refine'; text: string; detail: string; defaultOn: true; oreId: string; amount: number }
  | { id: 'build'; text: string; detail: string; defaultOn: true; recipeId: string; quantity: number }
  | { id: 'skill'; text: string; detail: string; defaultOn: true; skillId: string; level: 1 | 2 | 3 | 4 | 5 }
  | { id: 'sell'; text: string; detail: string; defaultOn: false; value: number };

/** <summary>Plain-text duration such as "1h 40m" or "25m", used in plan details.</summary> */
function shortDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

/** <summary>What to restart after a break: idle refinery, idle factory, empty skill queue, and optionally selling ore.</summary> */
export function buildReturnPlan(state: GameState): ReturnPlanItem[] {
  const plan: ReturnPlanItem[] = [];
  const hasHq = !!state.systems.factions.homeStationId;
  if (hasHq && state.unlocks['system-reprocessing'] && state.systems.reprocessing.queue.length === 0) {
    const best = rankRefiningOptions(state)[0];
    if (best && best.profitPerHour > 0) {
      plan.push({
        id: 'refine',
        text: `Restart the refinery with ${RESOURCE_REGISTRY[best.oreId]?.name ?? best.oreId}`,
        detail: `${shortDuration(best.secondsOfWork)} of work`,
        defaultOn: true,
        oreId: best.oreId,
        amount: best.batches * 100,
      });
    }
  }
  if (hasHq && state.unlocks['system-manufacturing'] && state.systems.manufacturing.queue.length === 0) {
    const best = rankManufacturingOptions(state).find(option => (option.profitPerHour ?? 0) > 0);
    if (best) {
      const quantity = Math.max(1, Math.min(best.maxRuns, Math.floor(3600 / Math.max(1, best.secondsPerRun))));
      plan.push({
        id: 'build',
        text: `Build ${quantity} × ${MANUFACTURING_RECIPES[best.recipeId]?.name ?? best.name}`,
        detail: `${shortDuration(best.secondsPerRun * quantity)} job`,
        defaultOn: true,
        recipeId: best.recipeId,
        quantity,
      });
    }
  }
  if (!state.systems.skills.activeSkillId) {
    const next = suggestNextSkill(state);
    if (next) {
      plan.push({
        id: 'skill',
        text: `Queue ${SKILL_DEFINITIONS[next.skillId].name} ${['', 'I', 'II', 'III', 'IV', 'V'][next.level]}`,
        detail: shortDuration(next.seconds),
        defaultOn: true,
        skillId: next.skillId,
        level: next.level as 1 | 2 | 3 | 4 | 5,
      });
    }
  }
  if (state.unlocks['system-market']) {
    const value = oreStockValue(state);
    if (value > 0) plan.push({ id: 'sell', text: 'Sell the ore waiting at HQ', detail: `+${formatCredits(value)}`, defaultOn: false, value });
  }
  return plan;
}
