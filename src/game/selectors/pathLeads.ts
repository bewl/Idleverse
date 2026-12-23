import { meets } from '@/game/licences/licences.logic';
import type { GameState } from '@/types/game.types';
import type { StarSystem } from '@/types/galaxy.types';
import type { Contract } from '@/types/paths.types';
import type { FleetSummary } from '@/game/selectors/fleets';
import { formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { factoryRate, homeSystemId, hqLead, quoteInputs } from '@/game/selectors/growthLeads';
import { shortDuration } from '@/game/selectors/hq';
import { KIND_WEIGHT } from '@/game/selectors/leadWeights';
import { planTravel, type Lead, type LeadFact } from '@/game/selectors/leads';
import { bestRunsNearby } from '@/game/selectors/runSearch';
import { computeFleetCombatRating } from '@/game/systems/combat/combat.logic';
import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { copyRunsLeft, copyWork, jobSeconds, getResearchSpeedMultiplier, getResearchTimeForLevel, usableCopies } from '@/game/systems/manufacturing/manufacturing.logic';
import { TECH_RESEARCH_LEVEL, nextLabStep, recipeFor } from '@/game/selectors/techLab';
import { availableStock, getEffectiveSellPrice, getPurchaseQuote } from '@/game/systems/market/market.logic';
import { ORE_BELTS } from '@/game/systems/mining/mining.config';
import { sellableUnits } from '@/game/paths/bound';
import { openChains } from '@/game/paths/chains';
import { CHARTER_POINTS, chartersOf, charterBlocker, planPoints, pointBlocker, pointCost } from '@/game/paths/charters';
import { finishedCharts, starCharts } from '@/game/paths/charts';
import { jobExtras } from '@/game/tree/industrialistRules';
import { CONTRACT_COUNTER, contractFleetBlocker, contractOffers, contractPayer, contractTitle, contractWorth, earlyBonus, goodLabel, maxContracts, supplyRuns, supplySource, unitsReady } from '@/game/paths/contracts';
import { openContracts, unitsLeft } from '@/game/paths/contract.rules';
import { MIN_LOAN, creditLeft, creditTotal, loanTerms } from '@/game/paths/credit';
import { designsOf } from '@/game/paths/designs';
import { NULL_DEPTH, expeditionBlocker, expeditionDoors, expeditionStrength, forecastExpedition, hoursToDoor, maxDepth, skippedWormholes, strengthFor } from '@/game/paths/expeditions';
import { fightBlocker, jobBlocker } from '@/game/paths/fleetJobs';
import { freeLeaders } from '@/game/paths/leaders';
import { claimTerms, claimablePockets, claimsOf } from '@/game/paths/pairs';
import { partnerOffers, partnerRules, partnersOf } from '@/game/paths/partners';
import { regionName, systemOf } from '@/game/paths/places';
import { nextRankStep, pathCount, pathsOf, rankOpens } from '@/game/paths/ranks';
import { workingRegions } from '@/game/paths/regions';
import { assaultHours, strongholdIn, strongholdWorth } from '@/game/paths/strongholds';
import { engageRatio, patrolBounty } from '@/game/tree/mercenaryRules';
import { routeSlotsLeft, supplyLineBlocker, supplyLinePlans, type SupplyLinePlan } from '@/game/paths/supplyLines';
import { treeValue } from '@/game/tree/effects';
import { DEBT_SHARE } from '@/game/tree/traderRules';

/** <summary>The longest assault Next moves suggests, in hours.</summary> */
export const ASSAULT_LEAD_HOURS = 24;

/** <summary>The most hull damage an expedition suggested by Next moves is expected to take, in percent.</summary> */
export const EXPEDITION_LEAD_DAMAGE = 50;

/** <summary>How many times its fee a suggested loan must earn over its term.</summary> */
export const LOAN_LEAD_RETURN = 3;

/** <summary>The most of the bank Next moves suggests putting into a charter point.</summary> */
export const POINT_SPEND_SHARE = 0.4;

/** <summary>The most of the bank Next moves suggests spending on inputs for an order.</summary> */
export const ORDER_SPEND_SHARE = 0.8;

/** <summary>The most of an order's time its factory work may take before Next moves suggests taking it.</summary> */
export const ORDER_TIME_SHARE = 0.7;

/** <summary>The most of the bank Next moves suggests spending on research cores.</summary> */
export const LAB_SPEND_SHARE = 0.25;

const HOUR_MS = 3_600_000;
const CONTRACT_LINE = { protect: 'mercenary', supply: 'trader', bulk: 'industrialist', tech: 'industrialist', warship: 'industrialist' } as const;

interface PathLeadContext {
  state: GameState;
  systems: StarSystem[];
  /** <summary>Fleets that can take a job, those with nothing to do first.</summary> */
  free: readonly FleetSummary[];
}

interface FleetLeadFields extends Pick<Lead, 'id' | 'kind' | 'systemId' | 'title' | 'reason' | 'payoff' | 'score' | 'order' | 'line'> {
  upfront?: number;
}

function nameOf(state: GameState, systemId: string): string {
  return systemOf(state.galaxy.seed, systemId)?.name ?? systemId;
}

function fleetLead({ state, systems }: PathLeadContext, summary: FleetSummary, fields: FleetLeadFields): Lead | null {
  const here = summary.systemId === fields.systemId;
  const route = here ? null : planTravel(state, systems, summary.id, summary.systemId, fields.systemId);
  if (!here && !route) return null;
  const fleet = state.systems.fleet.fleets[summary.id];
  const now = fleet.combatOrder ? ` ${summary.name} is on patrol now.` : fleet.isScanning ? ` ${summary.name} is scanning now.` : '';
  return { ...fields, reason: `${fields.reason}${now}`, fleetId: summary.id, fleetName: summary.name, path: route?.path ?? [fields.systemId], legSecurity: route?.legSecurity ?? [], travelSeconds: route?.travelSeconds ?? 0, urgent: false };
}

function guardLeads(context: PathLeadContext, offers: readonly Contract[]): Lead[] {
  const { state } = context;
  return offers.filter(offer => offer.kind === 'protect').sort((a, b) => (b.payPerHour ?? 0) - (a.payPerHour ?? 0)).slice(0, 3).flatMap(offer => {
    const fleet = context.free.find(summary => !contractFleetBlocker(state, offer, summary.id));
    const lead = fleet && fleetLead(context, fleet, {
      id: `contract|${offer.id}`, kind: 'contract', systemId: offer.systemId, title: contractTitle(state, offer), line: 'mercenary',
      reason: `${contractPayer(state, offer)} pays ${formatCredits(offer.payPerHour ?? 0)} an hour for ${offer.guardHours} h, then ${formatCredits(offer.bonus ?? 0)}. Rating ${Math.round(computeFleetCombatRating(state, fleet.id))}, needs ${offer.minRating}.`,
      payoff: { amount: offer.payPerHour ?? 0, unit: 'isk-hour' }, score: KIND_WEIGHT.contract + 20, order: { type: 'acceptContract', offerId: offer.id, fleetId: fleet.id },
    });
    return lead ? [lead] : [];
  }).slice(0, 1);
}

function supplyLeads(context: PathLeadContext, offers: readonly Contract[]): Lead[] {
  const { state } = context;
  const found: Lead[] = [];
  for (const offer of offers) {
    if (offer.kind !== 'supply' || !offer.resourceId) continue;
    const fleet = context.free.find(summary => summary.state === 'idle' && !contractFleetBlocker(state, offer, summary.id));
    const source = fleet && supplySource(state, offer);
    if (!fleet || !source) continue;
    const spend = source.fromStock ? 0 : source.price * unitsLeft(offer);
    const profit = contractWorth(offer) - source.price * unitsLeft(offer);
    const trips = supplyRuns(state, offer, source.systemId, fleet.id);
    if (profit <= 0 || !trips || trips.hours > offer.dueHours * ORDER_TIME_SHARE) continue;
    const firstLoad = Math.min(spend, trips.perRun * source.price);
    if (firstLoad > (state.resources.credits ?? 0)) continue;
    const lead = fleetLead(context, fleet, {
      id: `contract|${offer.id}`, kind: 'contract', systemId: offer.systemId, title: contractTitle(state, offer), line: 'trader',
      reason: `${contractPayer(state, offer)} pays ${formatCredits(offer.unitPrice ?? 0)} each. ${source.fromStock ? 'It is in stock at HQ.' : `${nameOf(state, source.systemId)} sells it for ${formatCredits(source.price)}.`} ${trips.runs} ${trips.runs === 1 ? 'run' : 'runs'} in ${shortDuration(trips.hours * 3600)}, ${offer.dueHours} h to deliver.`,
      payoff: { amount: profit, unit: 'isk' }, score: KIND_WEIGHT.contract + Math.min(60, Math.log10(1 + profit) * 10), order: { type: 'acceptContract', offerId: offer.id, fleetId: fleet.id }, upfront: firstLoad,
    });
    if (lead) found.push(lead);
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 1);
}

/** <summary>What building the rest of an order takes and leaves.</summary> */
export interface OrderMargin {
  /** <summary>Marks for the inputs HQ is short of.</summary> */
  cost: number;
  /** <summary>What the order still pays, less the inputs: those bought and the worth of those in stock.</summary> */
  profit: number;
  /** <summary>Hours of work for HQ's factory line.</summary> */
  hours: number;
}

/**
 * <summary>What an order for goods is worth to a corporation that builds what it still needs, with missing inputs bought at HQ.</summary>
 * <param name="state">The game state.</param>
 * <param name="contract">An offer, or an order already taken.</param>
 * <returns>The margin, or null when nothing makes the good, its licence is missing, or HQ's market can't supply the inputs.</returns>
 */
export function orderMargin(state: GameState, contract: Contract): OrderMargin | null {
  const good = contract.resourceId;
  const recipe = MANUFACTURING_RECIPES[recipeFor(good) ?? ''];
  if (!recipe || !good || !meets(state, recipe.requiredLicence)) return null;
  const queued = state.systems.manufacturing.queue.filter(job => job.recipeId === recipe.id).reduce((sum, job) => sum + job.quantity * recipe.outputs[good], 0);
  const units = Math.max(0, unitsLeft(contract) - (contract.takenAt === undefined ? 0 : Math.min(unitsReady(state, contract), unitsLeft(contract)) + queued));
  const runs = Math.ceil(units / recipe.outputs[good]);
  const quote = quoteInputs(state, recipe.inputs, runs, homeSystemId(state));
  if (!quote) return null;
  const extras = Object.entries(jobExtras(state, recipe, runs)).reduce((sum, [id, amount]) => sum + amount * getEffectiveSellPrice(state, id), 0);
  return { cost: quote.cost, profit: units * (contract.unitPrice ?? 0) + earlyBonus(state, contract) + extras - quote.cost - quote.usedValue, hours: jobSeconds(state, recipe.id, Math.max(1, runs)) * (runs > 0 ? 1 : 0) / 3600 };
}

function orderLeads({ state }: PathLeadContext, offers: readonly Contract[]): Lead[] {
  const leads: Lead[] = [];
  const open = openContracts(state).filter(contract => contract.kind !== 'protect' && contract.kind !== 'supply');
  let working = 0;
  for (const contract of open) {
    const ready = Math.min(unitsReady(state, contract), unitsLeft(contract));
    const soon = (contract.dueAt ?? Infinity) - state.lastUpdatedAt < 2 * HOUR_MS;
    if (ready > 0 && (ready >= unitsLeft(contract) || soon)) {
      working++;
      leads.push(hqLead(state, {
        id: `deliver|${contract.id}`, kind: 'contract', title: `Hand over ${formatResourceAmount(ready, 0)} ${goodLabel(contract.resourceId)}`, line: CONTRACT_LINE[contract.kind],
        reason: `${contractPayer(state, contract)} pays ${formatCredits(contract.unitPrice ?? 0)} each. It still needs ${formatResourceAmount(unitsLeft(contract), 0)}.`,
        order: { type: 'deliverContract', contractId: contract.id }, score: KIND_WEIGHT.contract + 180, facts: [{ label: 'Due in', value: shortDuration(((contract.dueAt ?? 0) - state.lastUpdatedAt) / 1000) }],
        payoff: { amount: ready * (contract.unitPrice ?? 0), unit: 'isk' },
      }));
      continue;
    }
    const recipeId = recipeFor(contract.resourceId);
    const recipe = recipeId ? MANUFACTURING_RECIPES[recipeId] : null;
    if (!recipe || !recipeId || !contract.resourceId) continue;
    const queued = state.systems.manufacturing.queue.filter(job => job.recipeId === recipeId).reduce((sum, job) => sum + job.quantity, 0);
    const needed = Math.ceil((unitsLeft(contract) - ready) / recipe.outputs[contract.resourceId]) - queued;
    if (needed < 1) {
      working++;
      continue;
    }
    const copy = recipe.isTech2 ? usableCopies(state, recipeId)[0] : undefined;
    if ((recipe.isTech2 && !copy) || (orderMargin(state, contract)?.profit ?? 1) <= 0) continue;
    working++;
    const wanted = Math.min(needed, copy ? copyRunsLeft(state, copy) : Infinity);
    const possible = Math.min(wanted, ...Object.entries(recipe.inputs).map(([id, amount]) => Math.floor((state.resources[id] ?? 0) / amount)));
    if (possible < wanted) {
      const home = homeSystemId(state);
      const supplied = Math.min(wanted, ...Object.entries(recipe.inputs).map(([id, amount]) => Math.floor(((state.resources[id] ?? 0) + availableStock(state, id, home)) / amount)));
      const whole = supplied > possible ? quoteInputs(state, recipe.inputs, supplied, home) : null;
      const budget = (state.resources.credits ?? 0) * ORDER_SPEND_SHARE;
      const runs = whole && whole.cost > budget ? Math.floor(supplied * budget / whole.cost) : supplied;
      const quote = whole && whole.cost > budget ? quoteInputs(state, recipe.inputs, runs, home) : whole;
      if (quote && quote.items.length > 0 && runs > possible && quote.cost <= budget && (runs >= wanted || runs >= possible + wanted * 0.1)) {
        leads.push(hqLead(state, {
          id: `contract-inputs|${contract.id}|${Math.round((contract.delivered ?? 0) + ready)}`, kind: 'produce', title: `Buy inputs for ${formatResourceAmount(runs * recipe.outputs[contract.resourceId], 0)} × ${goodLabel(contract.resourceId)}`, line: 'industrialist',
          reason: `${contractPayer(state, contract)} still needs ${formatResourceAmount(unitsLeft(contract) - ready, 0)}. HQ sells what is missing.`,
          order: { type: 'buyList', items: quote.items, systemId: home }, score: KIND_WEIGHT.produce + 55,
          facts: [{ label: 'Cost', value: formatCredits(Math.ceil(quote.cost)) }, { label: 'Due in', value: shortDuration(((contract.dueAt ?? 0) - state.lastUpdatedAt) / 1000) }],
          payoff: { amount: runs * recipe.outputs[contract.resourceId] * (contract.unitPrice ?? 0), unit: 'isk' },
        }));
        continue;
      }
    }
    if (possible < 1) continue;
    const units = possible * recipe.outputs[contract.resourceId];
    leads.push(hqLead(state, {
      id: `contract-build|${contract.id}`, kind: 'produce', title: `Build ${formatResourceAmount(units, 0)} ${goodLabel(contract.resourceId)} for ${contractPayer(state, contract)}`, line: 'industrialist',
      reason: `The order still needs ${formatResourceAmount(unitsLeft(contract) - ready, 0)}. The inputs for ${formatResourceAmount(units, 0)} are in stock.`,
      order: { type: 'build', recipeId, quantity: possible, blueprintId: copy?.id }, score: KIND_WEIGHT.produce + 60, facts: [{ label: 'Due in', value: shortDuration(((contract.dueAt ?? 0) - state.lastUpdatedAt) / 1000) }],
      payoff: { amount: units * (contract.unitPrice ?? 0), unit: 'isk' },
    }));
  }
  if (working > 0 || open.length >= maxContracts(state)) return leads;
  const usual = factoryRate(state);
  const counts = nextRankStep(state, 'industrialist')?.counter;
  const best = offers
    .filter(offer => offer.kind === 'bulk' || offer.kind === 'tech' || offer.kind === 'warship')
    .flatMap(offer => {
      const recipeId = recipeFor(offer.resourceId) ?? '';
      if (MANUFACTURING_RECIPES[recipeId]?.isTech2 && usableCopies(state, recipeId).length === 0) return [];
      const margin = orderMargin(state, offer);
      if (!margin || margin.profit <= 0 || margin.hours > offer.dueHours * ORDER_TIME_SHARE || margin.cost > (state.resources.credits ?? 0) * ORDER_SPEND_SHARE) return [];
      const gain = margin.profit - usual * margin.hours;
      return gain > 0 || CONTRACT_COUNTER[offer.kind] === counts ? [{ offer, margin, gain }] : [];
    })
    .sort((a, b) => b.gain - a.gain)[0];
  if (best) {
    const { offer, margin } = best;
    leads.push(hqLead(state, {
      id: `contract|${offer.id}`, kind: 'contract', title: `Take the order for ${contractTitle(state, offer)}`, line: 'industrialist',
      reason: `${contractPayer(state, offer)} pays ${formatCredits(offer.unitPrice ?? 0)} each; the market average is ${formatCredits(state.systems.market.prices[offer.resourceId ?? ''] ?? 0)}.`,
      order: { type: 'acceptContract', offerId: offer.id, fleetId: null }, score: KIND_WEIGHT.contract,
      facts: [
        { label: 'Pays', value: formatCredits(contractWorth(offer)) },
        { label: 'Inputs to buy', value: formatCredits(Math.ceil(margin.cost)) },
        { label: 'Factory time', value: shortDuration(margin.hours * 3600) },
        { label: 'Per factory hour', value: `${formatCredits(Math.round(margin.profit / margin.hours))} (usual ${formatCredits(Math.round(usual))})` },
        { label: 'Due in', value: `${offer.dueHours} h` },
      ],
      payoff: { amount: Math.round(margin.profit), unit: 'isk' },
    }));
  }
  return leads;
}

function labLeads({ state }: PathLeadContext): Lead[] {
  const step = nextLabStep(state);
  if (!step) return [];
  const goal = MANUFACTURING_RECIPES[step.recipeId].name;
  const fields = { kind: 'produce' as const, line: 'industrialist' as const, score: KIND_WEIGHT.produce + 30 };
  const speed = getResearchSpeedMultiplier(state);
  if (step.kind === 'buy-cores') {
    const home = homeSystemId(state);
    const quote = availableStock(state, step.datacoreId, home) >= step.amount ? getPurchaseQuote(state, step.datacoreId, home, step.amount) : null;
    if (!quote || quote.totalCost > (state.resources.credits ?? 0) * LAB_SPEND_SHARE) return [];
    return [hqLead(state, {
      ...fields, id: `lab|cores|${step.datacoreId}`, title: `Buy ${step.amount} ${goodLabel(step.datacoreId)}`,
      reason: `Each one researches a blueprint one level. Level ${TECH_RESEARCH_LEVEL} opens ${goal}, which Advanced orders ask for.`,
      order: { type: 'buy', resourceId: step.datacoreId, amount: step.amount, systemId: home },
      facts: [{ label: 'Cost', value: formatCredits(Math.ceil(quote.totalCost)) }, { label: 'Opens', value: goal }], hint: formatCredits(Math.ceil(quote.totalCost)),
    })];
  }
  if (step.kind === 'research') {
    const blueprint = state.systems.manufacturing.blueprints.find(entry => entry.id === step.blueprintId);
    const time = shortDuration(getResearchTimeForLevel(step.level - 1) / speed);
    return [hqLead(state, {
      ...fields, id: `lab|research|${step.blueprintId}|${step.level}`, title: `Research ${MANUFACTURING_RECIPES[blueprint?.itemId ?? '']?.name ?? ''} to level ${step.level}`,
      reason: `Level ${TECH_RESEARCH_LEVEL} opens ${goal}, which Advanced orders ask for.`, order: { type: 'research', blueprintId: step.blueprintId },
      facts: [{ label: 'Level', value: `${step.level - 1} of ${TECH_RESEARCH_LEVEL}` }, { label: 'Lab time', value: time }, { label: 'Opens', value: goal }], hint: time,
    })];
  }
  const time = shortDuration(copyWork(state, step.runs) / speed);
  return [hqLead(state, {
    ...fields, id: `lab|copy|${step.blueprintId}`, title: `Copy the ${goal} blueprint`, reason: 'Advanced jobs are built from a copy, and none is left.',
    order: { type: 'copyBlueprint', blueprintId: step.blueprintId, runs: step.runs }, facts: [{ label: 'Runs', value: String(step.runs) }, { label: 'Lab time', value: time }], hint: time,
  })];
}

function fightLeads(context: PathLeadContext): Lead[] {
  const { state } = context;
  if (!rankOpens(state, 'leaders')) return [];
  const fighters = context.free.filter(summary => !fightBlocker(state, summary.id)).map(summary => ({ summary, rating: computeFleetCombatRating(state, summary.id) })).sort((a, b) => b.rating - a.rating);
  if (fighters.length === 0) return [];
  const leads: Array<Lead | null> = [];
  const hunted = new Set(Object.values(state.systems.fleet.fleets).map(fleet => fleet.combatOrder?.targetGroupId));
  for (const region of workingRegions(state)) {
    for (const leader of freeLeaders(state, region)) {
      const fighter = [...fighters].reverse().find(entry => entry.rating >= leader.strength * engageRatio(state));
      if (!fighter || hunted.has(leader.id)) continue;
      leads.push(fleetLead(context, fighter.summary, {
        id: `hunt|${leader.id}`, kind: 'hunt', systemId: leader.systemId, title: `Hunt ${leader.name}`, line: 'mercenary',
        reason: `Rating ${Math.round(fighter.rating)} against strength ${Math.round(leader.strength)}. ${leader.name} leaves ${regionName(state.galaxy.seed, region)} in ${shortDuration((leader.leavesAt - state.lastUpdatedAt) / 1000)}.`,
        payoff: { amount: patrolBounty(state, state.systems.fleet.fleets[fighter.summary.id], leader, fighter.rating), unit: 'isk' }, score: KIND_WEIGHT.hunt + Math.min(60, Math.log10(1 + leader.bounty) * 10), order: { type: 'hunt', fleetId: fighter.summary.id, leaderId: leader.id },
      }));
    }
    const hold = rankOpens(state, 'strongholds') ? strongholdIn(state, region) : null;
    if (!hold || hold.taken || hunted.has(hold.id)) continue;
    const { summary, rating } = fighters[0];
    const hours = assaultHours(hold, rating, state);
    if (hours > ASSAULT_LEAD_HOURS) continue;
    leads.push(fleetLead(context, summary, {
      id: `assault|${hold.id}`, kind: 'hunt', systemId: hold.systemId, title: `Assault ${hold.name}`, line: 'mercenary',
      reason: `Stage ${hold.stage + 1} of ${hold.stages.length}. Rating ${Math.round(rating)} takes it in about ${shortDuration(hours * 3600)}, repairs included.`,
      payoff: { amount: strongholdWorth(hold, state), unit: 'isk' }, score: KIND_WEIGHT.hunt + 80, order: { type: 'assault', fleetId: summary.id, holdId: hold.id },
    }));
  }
  return leads.filter((lead): lead is Lead => !!lead).sort((a, b) => b.score - a.score).slice(0, 2);
}

function surveyLeads(context: PathLeadContext): Lead[] {
  const { state } = context;
  const leads: Array<Lead | null> = [];
  const scouts = context.free.filter(summary => !jobBlocker(state, summary.id));
  const scout = scouts.find(summary => (state.systems.fleet.fleets[summary.id].wings ?? []).some(wing => wing.type === 'recon' && wing.shipIds.length > 0)) ?? scouts[0];
  if (scout && state.unlocks['system-exploration']) {
    for (const chain of openChains(state)) {
      if (Object.values(state.systems.fleet.fleets).some(fleet => fleet.isScanning && (fleet.fleetOrder?.destinationSystemId ?? fleet.currentSystemId) === chain.systemId)) continue;
      leads.push(fleetLead(context, scout, {
        id: `chain|${chain.id}|${chain.step}`, kind: 'survey', systemId: chain.systemId, title: `Follow ${chain.name}`, line: 'explorer',
        reason: `Site ${chain.step} of ${chain.steps} is in ${nameOf(state, chain.systemId)}. Loot grows at every site.`,
        payoff: null, score: KIND_WEIGHT.survey + 40 + chain.step * 5, order: { type: 'explore', fleetId: scout.id, systemId: chain.systemId },
      }));
    }
  }
  if (rankOpens(state, 'charts')) {
    const done = finishedCharts(state).find(chart => chart.fate === null);
    if (done) leads.push(hqLead(state, {
      id: `settle|${done.key}`, kind: 'survey', title: `Sell or keep the ${done.name} chart`, line: 'explorer', reason: `All ${done.systems.length} systems are charted.`,
      order: { type: 'openPaths', tab: 'survey' }, score: KIND_WEIGHT.survey + 60, facts: [{ label: 'Sold', value: 'NPC trade there ×1.5' }, { label: 'Kept', value: '+1 signal a system, NPC trade ×0.5' }], payoff: { amount: done.price, unit: 'isk' },
    }));
    const next = scout && !Object.values(state.systems.fleet.fleets).some(fleet => fleet.chartingKey) ? starCharts(state).find(chart => chart.fate === null && chart.charted < chart.systems.length) : undefined;
    const target = next?.systems.find(system => !state.galaxy.visitedSystems[system.id]);
    if (scout && next && target) leads.push(fleetLead(context, scout, {
      id: `chart|${next.key}`, kind: 'survey', systemId: target.id, title: `Chart ${next.name}`, line: 'explorer', reason: `${next.charted} of ${next.systems.length} systems charted. The fleet flies to the rest by itself.`,
      payoff: { amount: next.price, unit: 'isk' }, score: KIND_WEIGHT.survey, order: { type: 'chart', fleetId: scout.id, chartKey: next.key },
    }));
  }
  if (rankOpens(state, 'expeditions')) {
    const doors = expeditionDoors(state);
    const trips = context.free.filter(summary => !expeditionBlocker(state, summary.id)).flatMap(summary => {
      const door = doors.map(id => ({ id, hours: hoursToDoor(state, summary.id, id) })).filter((entry): entry is { id: string; hours: number } => entry.hours !== null).sort((a, b) => a.hours - b.hours)[0];
      if (!door) return [];
      const fleet = state.systems.fleet.fleets[summary.id];
      for (let depth = maxDepth(state); depth >= (summary.state === 'idle' ? skippedWormholes(state) + 1 : NULL_DEPTH); depth--) {
        if (expeditionStrength(state, fleet) < strengthFor(depth)) continue;
        const forecast = forecastExpedition(state, fleet, depth, 0);
        if (forecast.reaches >= depth && forecast.damage <= EXPEDITION_LEAD_DAMAGE) return [{ summary, door, depth, forecast }];
      }
      return [];
    }).sort((a, b) => b.forecast.isk - a.forecast.isk);
    const trip = trips[0];
    if (trip) leads.push(fleetLead(context, trip.summary, {
      id: `expedition|${trip.summary.id}|${trip.door.id}`, kind: 'survey', systemId: trip.door.id, title: `Expedition, ${trip.depth} wormhole${trip.depth === 1 ? '' : 's'} deep`, line: 'explorer',
      reason: `Away for ${Math.round(trip.forecast.hours)} h from ${nameOf(state, trip.door.id)}. Expect ${Math.round(trip.forecast.datacores)} research cores and ${Math.round(trip.forecast.damage)}% hull damage.`,
      payoff: { amount: trip.forecast.isk, unit: 'isk' }, score: KIND_WEIGHT.survey + 50, order: { type: 'expedition', fleetId: trip.summary.id, doorId: trip.door.id, depth: trip.depth, supplies: 0 },
    }));
  }
  return leads.filter((lead): lead is Lead => !!lead);
}

let loanRuns: { key: string; now: number; richer: { iskPerHour: number; cargoCost: number } | null } | null = null;

function loanLeads(context: PathLeadContext): Lead[] {
  const { state } = context;
  if (creditLeft(state) < MIN_LOAN || (pathsOf(state).loans ?? []).length > 0) return [];
  const [bigger] = biggerLoadLoan(context);
  if (bigger) return [bigger];
  const step = nextRankStep(state, 'trader');
  const debt = debtLoan(state, step?.counter === 'loansRepaid');
  if (debt) return [debt];
  if (step?.counter !== 'loansRepaid') return [];
  const [term] = loanTerms(state);
  return [hqLead(state, {
    id: `loan-rank|${pathCount(state, 'loansRepaid')}`, kind: 'credit', title: `Borrow ${formatCredits(MIN_LOAN)} and pay it back`, line: 'trader',
    reason: `Trader rank ${step.rank} needs ${step.goal} loans repaid on time and opens ${step.unlockName}. The bank pays this one back by itself in ${term.hours} h.`,
    order: { type: 'loan', amount: MIN_LOAN, hours: term.hours }, score: KIND_WEIGHT.credit,
    facts: [{ label: 'Fee', value: formatCredits(Math.ceil(MIN_LOAN * term.fee)) }, { label: 'Repaid so far', value: `${pathCount(state, 'loansRepaid')} of ${step.goal}` }],
  })];
}

function debtLoan(state: GameState, soon: boolean): Lead | null {
  const share = treeValue(state, 'runLoan');
  if (share <= 0) return null;
  const since = state.lastUpdatedAt - 3_600_000;
  const usual = (state.history?.runs ?? []).filter(run => run.endedAt > since).reduce((sum, run) => sum + Math.max(0, (run.income ?? run.cost) - run.cost), 0);
  const terms = loanTerms(state);
  const term = terms[soon ? 0 : terms.length - 1];
  const amount = Math.min(creditLeft(state), Math.max(MIN_LOAN, Math.ceil(creditTotal(state) * DEBT_SHARE * 1.15 / 1000) * 1000));
  const fee = amount * term.fee;
  const gain = usual * share;
  if (gain * term.hours < fee * LOAN_LEAD_RETURN) return null;
  return hqLead(state, {
    id: 'loan-debt', kind: 'credit', title: `Borrow ${formatCredits(amount)} to raise trade profit`, line: 'trader',
    reason: `Your skills add ${Math.round(share * 100)}% to the profit of every trade run while you owe at least a quarter of your credit.`,
    order: { type: 'loan', amount, hours: term.hours }, score: KIND_WEIGHT.credit, facts: [{ label: 'Fee', value: formatCredits(Math.round(fee)) }, { label: 'Pay back in', value: `${term.hours} h` }], payoff: { amount: gain, unit: 'isk-hour' },
  });
}

function biggerLoadLoan({ state, systems, free }: PathLeadContext): Lead[] {
  const left = creditLeft(state);
  const bank = state.resources.credits ?? 0;
  const fleetId = free.find(summary => !jobBlocker(state, summary.id))?.id;
  if (!fleetId || routeSlotsLeft(state) < 1) return [];
  const from = state.systems.fleet.fleets[fleetId].currentSystemId;
  const key = `${state.galaxy.seed}|${fleetId}|${from}|${Math.floor(state.lastUpdatedAt / 60_000)}|${Math.round(Math.log2(1 + bank) * 4)}`;
  if (loanRuns?.key !== key) {
    const best = bestRunsNearby(state, from, fleetId, systems, bank + left)[0];
    const cargoCost = best ? best.run.amount * best.run.buyPrice : 0;
    const affordable = cargoCost <= bank;
    loanRuns = {
      key,
      now: affordable ? best?.iskPerHour ?? 0 : bestRunsNearby(state, from, fleetId, systems, bank)[0]?.iskPerHour ?? 0,
      richer: affordable ? null : { iskPerHour: best.iskPerHour, cargoCost },
    };
  }
  const { now, richer } = loanRuns;
  if (!richer) return [];
  const amount = Math.min(left, Math.max(MIN_LOAN, Math.ceil((richer.cargoCost * 1.1 - bank) / 1000) * 1000));
  const extra = richer.iskPerHour - now;
  const term = loanTerms(state)[1];
  const fee = amount * term.fee;
  if (amount < MIN_LOAN || extra * term.hours < fee * LOAN_LEAD_RETURN) return [];
  return [hqLead(state, {
    id: 'loan', kind: 'credit', title: `Borrow ${formatCredits(amount)} for bigger loads`, line: 'trader',
    reason: `A trade run bought with it earns ${formatCredits(Math.round(richer.iskPerHour))} an hour; your bank alone allows ${formatCredits(Math.round(now))}.`,
    order: { type: 'loan', amount, hours: term.hours }, score: KIND_WEIGHT.credit, facts: [{ label: 'Fee', value: formatCredits(Math.round(fee)) }, { label: 'Pay back in', value: `${term.hours} h` }], payoff: { amount: extra, unit: 'isk-hour' },
  })];
}

function partnerLeads({ state }: PathLeadContext): Lead[] {
  if (!rankOpens(state, 'partners')) return [];
  const leads: Lead[] = [];
  for (const partner of partnersOf(state)) {
    const units = Math.min(partner.unitsPerDay - partner.delivered, Math.floor(sellableUnits(state, partner.resourceId)));
    if (units <= 0 || units < partner.unitsPerDay - partner.delivered) continue;
    leads.push(hqLead(state, {
      id: `partner-deliver|${partner.corpId}`, kind: 'contract', title: `Deliver ${formatResourceAmount(units, 0)} ${goodLabel(partner.resourceId)} to your partner`, line: 'trader',
      reason: `It keeps ${formatCredits(partner.payPerHour)} an hour coming in.`, order: { type: 'partnerDeliver', corpId: partner.corpId }, score: KIND_WEIGHT.contract + 100,
      facts: [{ label: 'Due in', value: shortDuration((partner.dayEndsAt - state.lastUpdatedAt) / 1000) }], payoff: { amount: units * (state.systems.market.prices[partner.resourceId] ?? 0), unit: 'isk' },
    }));
  }
  const offer = partnersOf(state).length < partnerRules(state).most ? partnerOffers(state).find(terms => sellableUnits(state, terms.resourceId) >= terms.unitsPerDay) : undefined;
  if (offer) leads.push(hqLead(state, {
    id: `partner|${offer.corp.id}`, kind: 'contract', title: `Partner with ${offer.name}`, line: 'trader', reason: `They pay by the hour for ${formatResourceAmount(offer.unitsPerDay, 0)} ${goodLabel(offer.resourceId)} a day. Today's load is in stock.`,
    order: { type: 'addPartner', corpId: offer.corp.id }, score: KIND_WEIGHT.contract + 40, facts: [{ label: 'Daily delivery', value: `${formatResourceAmount(offer.unitsPerDay, 0)} ${goodLabel(offer.resourceId)}` }], payoff: { amount: offer.payPerHour, unit: 'isk-hour' },
  }));
  return leads;
}

let linePlan: { key: string; plan: SupplyLinePlan | null } | null = null;

function supplyLineLeads(context: PathLeadContext): Lead[] {
  const { state } = context;
  const fleet = routeSlotsLeft(state) > 0 ? context.free.find(summary => !supplyLineBlocker(state, summary.id)) : undefined;
  if (!fleet) return [];
  const key = `${state.galaxy.seed}|${fleet.id}|${Math.floor(state.lastUpdatedAt / 300_000)}`;
  if (linePlan?.key !== key) linePlan = { key, plan: supplyLinePlans(state, fleet.id)[0] ?? null };
  const { plan } = linePlan;
  if (!plan) return [];
  const good = Object.keys(MANUFACTURING_RECIPES[plan.recipeId].outputs)[0];
  return [hqLead(state, {
    id: `line|${fleet.id}|${plan.recipeId}`, kind: 'trade', title: `Start a ${goodLabel(good)} supply line`, line: 'trader',
    reason: `${fleet.name} buys the inputs, HQ builds, and the fleet sells the goods in ${nameOf(state, plan.legs[plan.legs.length - 1].toSystemId)}.`,
    order: { type: 'supplyLine', fleetId: fleet.id, recipeId: plan.recipeId }, score: KIND_WEIGHT.trade + 150, fleetId: fleet.id, fleetName: fleet.name,
    facts: [{ label: 'Fleet', value: fleet.name }, { label: 'Inputs a round', value: formatCredits(Math.round(plan.cost)) }, { label: 'Sells for', value: formatCredits(Math.round(plan.revenue)) }], payoff: { amount: plan.profit, unit: 'isk' },
  })];
}

function claimLeads({ state }: PathLeadContext): Lead[] {
  const terms = claimTerms(state);
  if (claimsOf(state).filter(claim => !claim.free).length >= terms.most || (state.resources.credits ?? 0) < terms.cost * 2) return [];
  const pocket = claimablePockets(state)[0];
  if (!pocket) return [];
  return [{ ...hqLead(state, {
    id: `claim|${pocket.siteId}`, kind: 'survey', title: `Claim the ore pocket in ${nameOf(state, pocket.systemId)}`, line: 'industrialist', reason: `${ORE_BELTS[pocket.beltId].name} there turns ×${terms.richness.toFixed(1)} rich.`,
    order: { type: 'claim', systemId: pocket.systemId }, score: KIND_WEIGHT.survey + 30, facts: [{ label: 'Costs', value: formatCredits(terms.cost) }, { label: 'Lasts', value: `${terms.days} days` }],
  }), systemId: pocket.systemId }];
}

function charterLeads({ state }: PathLeadContext): Lead[] {
  const leads: Lead[] = [];
  const { seed } = state.galaxy;
  for (const charter of chartersOf(state)) {
    const name = regionName(seed, charter.regionIndex);
    const spare = charter.points - planPoints((charter.next ?? charter).plan);
    if (spare > 0) leads.push(hqLead(state, {
      id: `plan|${charter.regionIndex}|${charter.points}`, kind: 'charter', title: `Spend ${spare} charter point${spare === 1 ? '' : 's'} in ${name}`, line: 'shared', reason: `${charter.points - spare} of ${charter.points} points are spent.`,
      order: { type: 'openPaths', tab: 'charters' }, score: KIND_WEIGHT.charter + 40, facts: [{ label: 'Points', value: `${charter.points} of ${CHARTER_POINTS}` }],
    }));
    const cost = pointCost(charter.points);
    if (pointBlocker(state, charter) || cost.credits > (state.resources.credits ?? 0) * POINT_SPEND_SHARE) continue;
    const facts: LeadFact[] = [{ label: 'Influence', value: String(cost.influence) }, { label: 'Marks', value: formatCredits(cost.credits) }];
    leads.push(hqLead(state, { id: `point|${charter.regionIndex}|${charter.points}`, kind: 'charter', title: `Buy charter point ${charter.points + 1} in ${name}`, line: 'shared', reason: `${charter.points} of ${CHARTER_POINTS} points so far.`, order: { type: 'buyPoint', regionIndex: charter.regionIndex }, score: KIND_WEIGHT.charter, facts }));
  }
  const region = workingRegions(state).find(index => !charterBlocker(state, index));
  if (region !== undefined) leads.push(hqLead(state, {
    id: `charter|${region}`, kind: 'charter', title: `Open a charter over ${regionName(seed, region)}`, line: 'shared', reason: 'Your Outpost there can hold one. Its points change how the whole region works.',
    order: { type: 'openCharter', regionIndex: region }, score: KIND_WEIGHT.charter + 60, facts: [{ label: 'Costs', value: 'Free to open' }],
  }));
  return leads.sort((a, b) => b.score - a.score).slice(0, 1);
}

function designLeads({ state }: PathLeadContext): Lead[] {
  if (!rankOpens(state, 'designs') || designsOf(state).length > 0) return [];
  return [hqLead(state, {
    id: 'design', kind: 'produce', title: 'Design your first ship', line: 'industrialist', reason: 'A design sells for 18% more with each trait and costs 7% more to build.',
    order: { type: 'openPaths', tab: 'designs' }, score: KIND_WEIGHT.produce + 20, facts: [{ label: 'Traits', value: '2 to a ship' }],
  })];
}

/**
 * <summary>What the ranks, contracts and charters offer now: jobs for idle fleets, orders to fill, charts and claims to settle, loans, partners and charter points.</summary>
 * <param name="free">Fleets that can take a job, those with nothing to do first; the rest are on patrol or scanning.</param>
 */
export function pathLeads(state: GameState, systems: StarSystem[], free: readonly FleetSummary[]): Lead[] {
  if (!state.paths) return [];
  const context: PathLeadContext = { state, systems, free };
  const offers = contractOffers(state);
  return [
    ...fightLeads(context), ...guardLeads(context, offers), ...supplyLeads(context, offers), ...orderLeads(context, offers), ...labLeads(context), ...surveyLeads(context),
    ...loanLeads(context), ...partnerLeads(context), ...supplyLineLeads(context), ...claimLeads(context), ...charterLeads(context), ...designLeads(context),
  ];
}
