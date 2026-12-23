import { fleetSlots } from '@/game/paths/focuses';
import type { GameState, PlayerFleet, ShipInstance, TradeRouteChange, WingType } from '@/types/game.types';
import { NULL_DEPTH, expeditionStrength, strengthFor } from '@/game/paths/expeditions';
import { jobBlocker } from '@/game/paths/fleetJobs';
import { rankOpens } from '@/game/paths/ranks';
import { hasFreeLine } from '@/game/tree/industrialistRules';
import type { StarSystem } from '@/types/galaxy.types';
import type { Lead } from '@/game/selectors/leads';
import { FOCUS_IDS, type FocusId } from '@/game/focus/focus.config';
import { FOCUS_LICENCES } from '@/game/licences/focusLicences';
import { hullLicence } from '@/game/licences/hullLicence';
import { meets, nextOpenerLicence, nextPlannedLicence } from '@/game/licences/licences.logic';
import { RESOURCE_REGISTRY, formatCredits, formatResourceAmount } from '@/game/resources/resourceRegistry';
import { bestInputsJob, homeSystemId, hqLead, licenceLead } from '@/game/selectors/growthLeads';
import { withinLicenceBudget } from '@/game/selectors/licences';
import { KIND_WEIGHT } from '@/game/selectors/leadWeights';
import { bestRunsNearby } from '@/game/selectors/runSearch';
import { settledRunProfit, tradeOpportunities, type TradeOpportunity } from '@/game/selectors/trade';
import { NPC_FACTION_CONFIGS_BY_SECURITY, PATROL_ENGAGE_RATIO } from '@/game/systems/combat/combat.config';
import { computeFleetCombatRating, fleetSecurityRating, pathPirateRisk } from '@/game/systems/combat/combat.logic';
import { costOfLoss } from '@/game/tree/traderRules';
import { HULL_DEFINITIONS } from '@/game/systems/fleet/fleet.config';
import { availableStock, getPurchaseQuote } from '@/game/systems/market/market.logic';

/** <summary>The most of the bank Next moves suggests spending on a new ship.</summary> */
export const SHIP_SPEND_SHARE = 0.9;

/** <summary>How many times today's rate a better run must earn before Next moves suggests changing a trade route.</summary> */
export const ROUTE_GROWTH_RATIO = 1.5;

/** <summary>The least a changed trade route must add, in marks per hour, before Next moves suggests it.</summary> */
export const ROUTE_GROWTH_MIN = 2_000;

/** <summary>How long a changed trade route flies its new run before Next moves suggests another change, in milliseconds.</summary> */
export const ROUTE_CHANGE_REST_MS = 60 * 60_000;

/** <summary>The most of the bank a changed route's cargo may cost.</summary> */
export const ROUTE_SPEND_SHARE = 0.8;

/** <summary>The rating at which a patrol beats every low-security group; ships bought after that start another patrol.</summary> */
export const FULL_PATROL_RATING = Math.max(...NPC_FACTION_CONFIGS_BY_SECURITY.lowsec.map(config => config.strengthRange[1])) * PATROL_ENGAGE_RATIO;

const WARSHIPS: ReadonlyArray<{ hullId: string }> = [{ hullId: 'cruiser' }, { hullId: 'destroyer' }, { hullId: 'frigate' }];

const SURVEY_HULL = 'frigate';

const FLEET_WING: Record<'mercenary' | 'explorer', { name: string; type: WingType }> = {
  mercenary: { name: 'Combat Wing', type: 'combat' },
  explorer: { name: 'Survey Wing', type: 'recon' },
};

function nameOf(resourceId: string): string {
  return RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
}

function hasWing(fleet: PlayerFleet, type: WingType): boolean {
  return (fleet.wings ?? []).some(wing => wing.type === type && wing.shipIds.length > 0);
}

function patrolFleets(state: GameState): Array<{ fleet: PlayerFleet; rating: number }> {
  const onRoute = new Set((state.systems.fleet.tradeRoutes ?? []).map(route => route.fleetId));
  return Object.values(state.systems.fleet.fleets)
    .filter(fleet => !onRoute.has(fleet.id) && !fleet.joinFleetId && (fleet.combatOrder?.type === 'patrol' || hasWing(fleet, 'combat')))
    .filter(fleet => !fleet.shipIds.some(id => state.systems.fleet.ships[id]?.assignedBeltId))
    .map(fleet => ({ fleet, rating: computeFleetCombatRating(state, fleet.id) }));
}

function looseShip(state: GameState, hullIds: readonly string[]): ShipInstance | undefined {
  return Object.values(state.systems.fleet.ships).find(ship => ship.fleetId === null && hullIds.includes(ship.shipDefinitionId));
}

function freshFleetName(state: GameState, base: string): string {
  const taken = new Set(Object.values(state.systems.fleet.fleets).map(fleet => fleet.name));
  let number = 2;
  while (taken.has(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

function deployLead(state: GameState, hullId: string, focus: FocusId, use: string): Lead {
  const name = HULL_DEFINITIONS[hullId].name;
  return hqLead(state, {
    id: `ship|deploy|${hullId}`,
    kind: 'ship',
    title: `Deploy your ${name}`,
    reason: `It is waiting in the hangar at HQ. Once deployed, it can ${use}.`,
    order: { type: 'deploy', hullId },
    score: KIND_WEIGHT.ship + 20,
    facts: [{ label: 'Ship', value: name }],
    line: focus,
  });
}

function buyWarshipLead(state: GameState, focus: FocusId, use: string): Lead | null {
  for (const { hullId } of WARSHIPS) {
    if (focus === 'explorer' && hullId === SURVEY_HULL) continue;
    const lead = buyShipLead(state, hullId, focus, use);
    if (lead) return lead;
  }
  return null;
}

function buyShipLead(state: GameState, hullId: string, focus: FocusId, use: string): Lead | null {
  const hull = HULL_DEFINITIONS[hullId];
  const systemId = homeSystemId(state);
  if (!meets(state, hullLicence(hullId))) return null;
  if (availableStock(state, hull.resourceId, systemId) < 1) return null;
  const quote = getPurchaseQuote(state, hull.resourceId, systemId, 1);
  if (!quote || quote.totalCost > (state.resources.credits ?? 0) * SHIP_SPEND_SHARE) return null;
  return hqLead(state, {
    id: `ship|buy|${hullId}`,
    kind: 'ship',
    title: `Buy a ${hull.name}`,
    reason: `It can ${use}.`,
    order: { type: 'buy', resourceId: hull.resourceId, amount: 1, systemId },
    score: KIND_WEIGHT.ship,
    facts: [
      { label: 'Cost', value: formatCredits(Math.ceil(quote.totalCost)) },
      { label: 'Left in the bank', value: formatCredits(Math.floor((state.resources.credits ?? 0) - quote.totalCost)) },
      { label: 'Combat rating', value: `${hull.baseCombatRating}` },
    ],
    hint: formatCredits(Math.ceil(quote.totalCost)),
    line: focus,
  });
}

function deployable(state: GameState, hullId: string): boolean {
  return inHangar(state, hullId) && meets(state, hullLicence(hullId));
}

function inHangar(state: GameState, hullId: string): boolean {
  return (state.resources[HULL_DEFINITIONS[hullId].resourceId] ?? 0) >= 1;
}

function warshipLeads(state: GameState): Lead[] {
  const { fleets } = state.systems.fleet;
  const maxFleets = fleetSlots(state);
  const slotFree = Object.keys(fleets).length < maxFleets;
  const patrols = patrolFleets(state);
  const growing = patrols.filter(entry => entry.rating < FULL_PATROL_RATING).sort((a, b) => b.rating - a.rating)[0];
  const use = growing ? `join ${growing.fleet.name}, now at rating ${Math.round(growing.rating)}` : 'start a patrol of its own';
  const loose = looseShip(state, WARSHIPS.map(ship => ship.hullId));
  if (loose) {
    if (!slotFree) return [];
    const hull = HULL_DEFINITIONS[loose.shipDefinitionId];
    if (growing) {
      return [hqLead(state, {
        id: `ship|reinforce|${loose.id}`,
        kind: 'ship',
        title: `Send the ${hull.name} to ${growing.fleet.name}`,
        reason: `It flies to ${growing.fleet.name} and joins it. The patrol waits where it is until the ${hull.name} arrives.`,
        order: { type: 'reinforce', shipId: loose.id, name: `${hull.name} reinforcement`, targetFleetId: growing.fleet.id },
        score: KIND_WEIGHT.ship + 20,
        facts: [{ label: 'Fleet rating now', value: `${Math.round(growing.rating)}` }, { label: `${hull.name} base rating`, value: `${hull.baseCombatRating}` }],
        fleetId: growing.fleet.id,
        fleetName: growing.fleet.name,
        line: 'mercenary',
      })];
    }
    return [formLead(state, loose, 'mercenary', freshFleetName(state, 'Patrol'))];
  }
  const waiting = WARSHIPS.find(ship => deployable(state, ship.hullId));
  if (waiting) return [deployLead(state, waiting.hullId, 'mercenary', use)];
  const lead = slotFree ? buyWarshipLead(state, 'mercenary', use) : null;
  return lead ? [lead] : [];
}

/** <summary>Suggests what one fleet still needs to reach Dark space on an expedition: warships sent to join the strongest survey fleet, and first a free fleet slot to send them with, made by joining two fleets.</summary> */
function expeditionFleetLeads(state: GameState): Lead[] {
  if (!rankOpens(state, 'expeditions') || !state.unlocks['system-market']) return [];
  const { fleets } = state.systems.fleet;
  const maxFleets = fleetSlots(state);
  const need = strengthFor(NULL_DEPTH);
  const all = Object.values(fleets).filter(fleet => !fleet.awayUntil && fleet.shipIds.length > 0);
  if (Object.values(fleets).some(fleet => fleet.joinFleetId || expeditionStrength(state, fleet) >= need)) return [];
  const able = all.filter(fleet => !fleet.chartingKey && !jobBlocker(state, fleet.id)).map(fleet => ({ fleet, strength: expeditionStrength(state, fleet) })).sort((a, b) => b.strength - a.strength);
  const target = able[0];
  if (!target) return [];
  const facts = [{ label: `${target.fleet.name} now`, value: `Strength ${Math.round(target.strength)}` }, { label: 'Dark space needs', value: `Strength ${Math.round(need)}` }];
  const use = `join ${target.fleet.name}, which needs strength ${Math.round(need)} to reach Dark space on an expedition`;
  const loose = looseShip(state, ['cruiser', 'destroyer']);
  const waiting = WARSHIPS.find(ship => ship.hullId !== SURVEY_HULL && deployable(state, ship.hullId));
  const buy = loose || waiting ? null : buyWarshipLead(state, 'explorer', use);
  if (!loose && !waiting && !buy) return [];
  if (Object.keys(fleets).length >= maxFleets) {
    const weakest = able.filter(entry => entry !== target && !entry.fleet.fleetOrder && !entry.fleet.combatOrder).pop();
    if (!weakest) return [];
    return [hqLead(state, {
      id: `ship|merge|${weakest.fleet.id}`, kind: 'ship', title: `Join ${weakest.fleet.name} into ${target.fleet.name}`, line: 'explorer',
      reason: `All ${maxFleets} fleet slots are used, and a warship needs one to fly to ${target.fleet.name}.`,
      order: { type: 'mergeFleet', fleetId: weakest.fleet.id, targetFleetId: target.fleet.id }, score: KIND_WEIGHT.ship + 20, facts, fleetId: weakest.fleet.id, fleetName: weakest.fleet.name,
    })];
  }
  if (!loose) return waiting ? [deployLead(state, waiting.hullId, 'explorer', use)] : buy ? [buy] : [];
  const hull = HULL_DEFINITIONS[loose.shipDefinitionId];
  return [hqLead(state, {
    id: `ship|reinforce|${loose.id}`, kind: 'ship', title: `Send the ${hull.name} to ${target.fleet.name}`, line: 'explorer',
    reason: `It flies to ${target.fleet.name} and joins it. The fleet waits where it is until the ${hull.name} arrives.`,
    order: { type: 'reinforce', shipId: loose.id, name: `${hull.name} reinforcement`, targetFleetId: target.fleet.id }, score: KIND_WEIGHT.ship + 20, facts, fleetId: target.fleet.id, fleetName: target.fleet.name,
  })];
}

function formLead(state: GameState, ship: ShipInstance, focus: 'mercenary' | 'explorer', name: string): Lead {
  const hull = HULL_DEFINITIONS[ship.shipDefinitionId];
  return hqLead(state, {
    id: `ship|form|${ship.id}`,
    kind: 'ship',
    title: `Form ${name} with the ${hull.name}`,
    reason: focus === 'mercenary' ? 'As a fleet it can take patrol orders.' : 'As a fleet it can survey a system your other fleets are not in.',
    order: { type: 'formFleet', shipId: ship.id, name, wing: FLEET_WING[focus] },
    score: KIND_WEIGHT.ship + 20,
    facts: [{ label: 'Ship', value: hull.name }, { label: 'Fleets', value: `${Object.keys(state.systems.fleet.fleets).length} of ${fleetSlots(state)}` }],
    line: focus,
  });
}

function surveyShipLeads(state: GameState): Lead[] {
  const { fleets } = state.systems.fleet;
  const maxFleets = fleetSlots(state);
  if (Object.keys(fleets).length >= maxFleets - (rankOpens(state, 'expeditions') ? 1 : 0)) return [];
  const loose = looseShip(state, [SURVEY_HULL]);
  if (loose) return [formLead(state, loose, 'explorer', freshFleetName(state, 'Survey'))];
  const use = 'survey a second system while your other fleets keep working';
  if (inHangar(state, SURVEY_HULL)) return [deployLead(state, SURVEY_HULL, 'explorer', use)];
  const lead = buyShipLead(state, SURVEY_HULL, 'explorer', use);
  return lead ? [lead] : [];
}

/**
 * <summary>Suggests factory inputs to buy at HQ when the factory is idle and a job earns more, even after paying for them, than any the stock already covers: everything missing for an hour of it.</summary>
 * <param name="state">The game state.</param>
 * <returns>The lead, or null when the factory is busy or closed or no such job pays.</returns>
 */
export function inputsLead(state: GameState): Lead | null {
  if (!hasFreeLine(state)) return null;
  const systemId = homeSystemId(state);
  const best = bestInputsJob(state);
  if (!best) return null;
  return hqLead(state, {
    id: `inputs|${best.recipeId}`,
    kind: 'produce',
    title: `Buy inputs for ${best.runs} × ${best.name}`,
    reason: 'The factory is idle, and this earns more than any job your stock covers. HQ sells what is missing.',
    order: { type: 'buyList', items: best.items, systemId },
    score: KIND_WEIGHT.produce - 10,
    facts: [
      { label: 'Buys', value: best.items.map(item => `${formatResourceAmount(item.amount, 0)} ${nameOf(item.resourceId)}`).join(', ') },
      { label: 'Cost', value: formatCredits(Math.ceil(best.cost)) },
    ],
    payoff: { amount: best.perHour, unit: 'isk-hour' },
    line: 'industrialist',
  });
}

/**
 * <summary>Suggests better work for trade routes that already run, leaving contract deliveries, supply lines and routes with several stops alone: a bigger load of the same good, or a run between any two known markets around it, once the bank or the markets allow a run that pays well above today's. Expected pirate losses are counted.</summary>
 * <param name="now">The game state.</param>
 * <param name="systems">Every system in the galaxy.</param>
 * <returns>One lead per route worth changing. Each counts the changes suggested before it, so two routes are not sent to crowd one market.</returns>
 */
export function routeGrowthLeads(now: GameState, systems: StarSystem[]): Lead[] {
  const leads: Lead[] = [];
  let state = now;
  const systemName = new Map(systems.map(system => [system.id, system.name]));
  for (const route of now.systems.fleet.tradeRoutes ?? []) {
    if (!route.enabled || route.nextRun || route.contractId || route.recipeId || (route.legs?.length ?? 0) > 1 || (route.mode ?? 'trade') !== 'trade' || route.pickFromPost || route.dropAtPost || route.health === 'losing') continue;
    if (state.lastUpdatedAt < (route.changedAt ?? 0) + ROUTE_CHANGE_REST_MS) continue;
    const bank = (state.resources.credits ?? 0) + route.buyCostForTransit;
    const guard = fleetSecurityRating(state, route.fleetId);
    const rateOf = (run: TradeOpportunity, amount: number): number =>
      (settledRunProfit(run, amount) - run.buyPrice * amount * costOfLoss(state, pathPirateRisk(state, run.path, guard, state.lastUpdatedAt).lossShare)) * 3600 / run.roundTripSeconds;
    const current = tradeOpportunities(state, route.fromSystemId, route.fleetId, systems, 1, { toSystemId: route.toSystemId, goodIds: new Set([route.resourceId]) })[0];
    const nowRate = current ? Math.max(0, rateOf(current, route.amountPerRun)) : 0;
    const best = bestRunsNearby(state, route.fromSystemId, route.fleetId, systems, bank * ROUTE_SPEND_SHARE)[0];
    if (!best || best.iskPerHour < nowRate * ROUTE_GROWTH_RATIO || best.iskPerHour - nowRate < ROUTE_GROWTH_MIN) continue;
    const { run } = best;
    const { amount } = run;
    const moves = run.fromSystemId !== route.fromSystemId;
    const sameRun = !moves && run.resourceId === route.resourceId && run.toSystemId === route.toSystemId;
    if (sameRun && amount <= route.amountPerRun) continue;
    const good = nameOf(run.resourceId);
    const nameAt = (id: string) => systemName.get(id) ?? id;
    const to = nameAt(run.toSystemId);
    const change: TradeRouteChange = { name: `${good} to ${to}`, ...(moves ? { fromSystemId: run.fromSystemId } : {}), toSystemId: run.toSystemId, resourceId: run.resourceId, amountPerRun: amount };
    state = { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: (state.systems.fleet.tradeRoutes ?? []).map(entry => entry.id === route.id ? { ...entry, nextRun: change } : entry) } } };
    leads.push(hqLead(state, {
      id: `route-change|${route.id}|${run.resourceId}|${run.fromSystemId}|${run.toSystemId}`,
      kind: 'trade',
      title: sameRun ? `Carry more on ${route.name}` : `Switch a route to ${good}`,
      reason: sameRun
        ? 'Its fleet, your bank and both markets now allow a bigger load.'
        : `${state.systems.fleet.fleets[route.fleetId]?.name ?? 'Its fleet'} would carry ${good} ${moves ? `from ${nameAt(run.fromSystemId)} ` : ''}to ${to} instead, from the next time it is empty.`,
      order: { type: 'changeRoute', routeId: route.id, change },
      score: KIND_WEIGHT.trade + 90,
      facts: [
        { label: 'Now', value: `${formatResourceAmount(route.amountPerRun, 0)} ${nameOf(route.resourceId)} · ${formatCredits(Math.round(nowRate))}/h` },
        { label: 'After', value: `${formatResourceAmount(amount, 0)} ${good} · ${formatCredits(Math.round(best.iskPerHour))}/h` },
        ...(sameRun ? [] : [{ label: 'Runs between', value: `${nameAt(route.fromSystemId)} and ${nameAt(route.toSystemId)} → ${nameAt(run.fromSystemId)} and ${to}` }]),
        { label: 'Upfront each run', value: `${formatCredits(Math.round(route.amountPerRun * (current?.buyPrice ?? 0)))} → ${formatCredits(Math.round(amount * run.buyPrice))}` },
      ],
      payoff: { amount: best.iskPerHour - nowRate, unit: 'isk-hour' },
      fleetId: route.fleetId,
      fleetName: state.systems.fleet.fleets[route.fleetId]?.name ?? '',
      line: 'trader',
    }));
  }
  return leads;
}

/**
 * <summary>Licences that lead into other lines of business, used when no fleet or facility has anything to offer there: first the one that opens a line, then the next step of its plan. Only those the bank can carry are suggested.</summary>
 * <param name="state">The game state.</param>
 * <param name="own">The focuses the corporation follows.</param>
 */
export function otherLineLicenceLeads(state: GameState, own: readonly FocusId[]): Lead[] {
  const opener = nextOpenerLicence(state, own);
  const others = FOCUS_IDS.filter(focus => !own.includes(focus) && focus !== opener?.focus);
  const wanted = [
    ...(opener ? [{ focus: opener.focus, licence: opener.licence }] : []),
    ...others.filter(focus => meets(state, FOCUS_LICENCES[focus].opener)).map(focus => ({ focus, licence: nextPlannedLicence(state, focus) })),
  ];
  return wanted.flatMap(({ focus, licence }) => (licence && withinLicenceBudget(state, licence.id) ? [licenceLead(state, licence, focus)] : []));
}

/**
 * <summary>Leads that grow a corporation along its focuses: warships for a mercenary, survey ships for an explorer and factory inputs for an industrialist, plus better runs for trade routes.</summary>
 * <param name="state">The game state.</param>
 * <param name="focuses">The focuses to grow along.</param>
 * <param name="systems">Every system in the galaxy.</param>
 */
export function focusGrowthLeads(state: GameState, focuses: readonly FocusId[], systems: StarSystem[]): Lead[] {
  const leads = routeGrowthLeads(state, systems);
  if (focuses.includes('mercenary')) leads.push(...warshipLeads(state));
  if (focuses.includes('explorer')) leads.push(...surveyShipLeads(state), ...(focuses.includes('mercenary') ? [] : expeditionFleetLeads(state)));
  if (focuses.includes('industrialist')) {
    const inputs = inputsLead(state);
    if (inputs) leads.push(inputs);
  }
  return leads;
}
