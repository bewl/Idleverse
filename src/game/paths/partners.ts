import { payIsk, saleSource } from '@/game/history/ledger';
import { sellableUnits } from '@/game/paths/bound';
import type { GameState, RouteLeg } from '@/types/game.types';
import type { Partner, PathNews } from '@/types/paths.types';
import { npcCorpLedger } from '@/game/systems/corporations/npcCorpLife';
import { NPC_SPECIALITY_GOODS, npcCorpById, npcCorpKnown, npcCorpLabel, npcCorps, type NpcCorp } from '@/game/systems/corporations/npcCorps';
import { RESOURCE_REGISTRY, formatCredits } from '@/game/resources/resourceRegistry';
import { randPick, rngFor } from '@/game/utils/prng';
import { earnInfluence } from '@/game/paths/charter.rules';
import { pathsOf, raisePath, rankOpens, withPaths } from '@/game/paths/ranks';
import { treeValue } from '@/game/tree/effects';

/** <summary>The most trading partners at once.</summary> */
export const MAX_PARTNERS = 5;

/** <summary>The share of a partner's hourly trade it pays the corporation.</summary> */
export const PARTNER_SHARE = 0.0015;

/** <summary>A day's delivery is worth this many hours of the partner's pay.</summary> */
export const PARTNER_QUOTA_HOURS = 4;

/** <summary>What a day's delivery is worth at least, in marks.</summary> */
export const PARTNER_QUOTA_MIN = 100_000;

/** <summary>What a partner pays for goods handed over at HQ, as a share of the base price.</summary> */
export const PARTNER_PRICE = 1;

/** <summary>Days in a row without a full delivery after which a partner leaves.</summary> */
export const PARTNER_PATIENCE = 3;

/** <summary>Influence a day with a full delivery earns in the partner's home region.</summary> */
export const PARTNER_INFLUENCE = 1;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** <summary>The terms a corporation offers: the good and daily units it wants, and what it pays each hour.</summary> */
export interface PartnerTerms {
  corp: NpcCorp;
  name: string;
  resourceId: string;
  unitsPerDay: number;
  payPerHour: number;
}

/** <summary>What skills make of the rules for partners: the most at once, the days they wait, what they pay for goods at HQ and the most runs a route flies in turn.</summary> */
export function partnerRules(state: GameState): { most: number; patience: number; price: number; legs: number } {
  return {
    most: Math.max(1, MAX_PARTNERS + treeValue(state, 'partnerMax')),
    patience: PARTNER_PATIENCE + treeValue(state, 'partnerPatience'),
    price: PARTNER_PRICE * Math.max(0, 1 + treeValue(state, 'partnerPrice')),
    legs: MAX_ROUTE_LEGS + treeValue(state, 'stops'),
  };
}

/** <summary>The corporation's trading partners.</summary> */
export function partnersOf(state: GameState): readonly Partner[] {
  return pathsOf(state).partners ?? [];
}

/** <summary>What a corporation would ask and pay as a partner today, or null when it trades nothing the market prices.</summary> */
export function partnerTerms(state: GameState, corpId: string): PartnerTerms | null {
  const corp = npcCorpById(state.galaxy.seed, corpId);
  if (!corp) return null;
  const { prices } = state.systems.market;
  const goods = NPC_SPECIALITY_GOODS[corp.speciality].filter(id => (prices[id] ?? 0) > 0 && id !== 'crokitite' && id !== 'voidsteel');
  if (goods.length === 0) return null;
  const resourceId = randPick(rngFor(state.galaxy.seed, `partner-${corpId}`), goods);
  const usualPay = Math.round(npcCorpLedger(state, corpId).iskPerHour * PARTNER_SHARE / 100) * 100;
  const payPerHour = Math.round(usualPay * Math.max(0.1, 1 + treeValue(state, 'partnerPay')));
  const units = Math.max(PARTNER_QUOTA_MIN, usualPay * PARTNER_QUOTA_HOURS) * (1 - treeValue(state, 'partnerQuota')) / prices[resourceId];
  const step = units >= 1000 ? 100 : units >= 100 ? 10 : 1;
  return { corp, name: npcCorpLabel(state, corpId), resourceId, unitsPerDay: Math.max(1, Math.round(units / step) * step), payPerHour };
}

/** <summary>The identified corporations that could become partners, best pay first.</summary> */
export function partnerOffers(state: GameState): PartnerTerms[] {
  if (!rankOpens(state, 'partners')) return [];
  const taken = new Set(partnersOf(state).map(partner => partner.corpId));
  return npcCorps(state.galaxy.seed)
    .filter(corp => !taken.has(corp.id) && npcCorpKnown(state, corp.id))
    .map(corp => partnerTerms(state, corp.id))
    .filter((terms): terms is PartnerTerms => terms !== null && terms.payPerHour > 0)
    .sort((a, b) => b.payPerHour - a.payPerHour);
}

/** <summary>Makes an identified corporation a trading partner on today's terms.</summary> */
export function addPartner(state: GameState, corpId: string): GameState | null {
  const terms = partnerOffers(state).find(offer => offer.corp.id === corpId);
  if (!terms || partnersOf(state).length >= partnerRules(state).most) return null;
  const partner: Partner = { corpId, resourceId: terms.resourceId, unitsPerDay: terms.unitsPerDay, payPerHour: terms.payPerHour, since: state.lastUpdatedAt, dayEndsAt: state.lastUpdatedAt + DAY_MS, delivered: 0, daysKept: 0, daysMissed: 0 };
  return withPaths(state, { partners: [...partnersOf(state), partner] });
}

/** <summary>Ends a partnership.</summary> */
export function dropPartner(state: GameState, corpId: string): GameState | null {
  return partnersOf(state).some(partner => partner.corpId === corpId) ? withPaths(state, { partners: partnersOf(state).filter(partner => partner.corpId !== corpId) }) : null;
}

/** <summary>The most runs a trade route with several stops can have.</summary> */
export const MAX_ROUTE_LEGS = 4;

/** <summary>Sets the runs a trade route flies in turn. Fewer than two makes it an ordinary route again.</summary>
 * <returns>The new state, or null when the route is loaded, carries for a contract, or the rank for several stops is missing.</returns>
 */
export function withRouteLegs(state: GameState, routeId: string, legs: readonly RouteLeg[]): GameState | null {
  const routes = state.systems.fleet.tradeRoutes ?? [];
  const route = routes.find(entry => entry.id === routeId);
  if (!route || route.contractId || (route.mode ?? 'trade') !== 'trade' || route.inTransit > 0 || legs.length > partnerRules(state).legs || (legs.length > 1 && !rankOpens(state, 'partners'))) return null;
  if (legs.some(leg => leg.fromSystemId === leg.toSystemId || leg.amountPerRun < 1)) return null;
  const next = legs.length > 1 ? { ...route, ...legs[0], legs: [...legs], legIndex: 0, health: undefined } : { ...route, ...(legs[0] ?? {}), legs: undefined, legIndex: undefined };
  return { ...state, systems: { ...state.systems, fleet: { ...state.systems.fleet, tradeRoutes: routes.map(entry => entry.id === routeId ? next : entry) } } };
}

function change(state: GameState, corpId: string, next: Partial<Partner>): GameState {
  return withPaths(state, { partners: partnersOf(state).map(partner => partner.corpId === corpId ? { ...partner, ...next } : partner) });
}

/** <summary>Counts goods a trade route sold in a partner's home system toward its daily delivery.</summary> */
export function creditPartners(state: GameState, resourceId: string, systemId: string, units: number): GameState {
  let s = state;
  for (const partner of partnersOf(state)) {
    if (partner.resourceId !== resourceId || units <= 0 || npcCorpById(state.galaxy.seed, partner.corpId)?.homeId !== systemId) continue;
    s = change(s, partner.corpId, { delivered: partner.delivered + units });
  }
  return s;
}

/** <summary>Hands a partner what is left of today's delivery from HQ stock, as much as there is, at the base price and what skills add.</summary> */
export function deliverToPartner(state: GameState, corpId: string): GameState | null {
  const partner = partnersOf(state).find(entry => entry.corpId === corpId);
  if (!partner) return null;
  const have = Math.floor(sellableUnits(state, partner.resourceId));
  const units = Math.min(have, Math.max(0, partner.unitsPerDay - partner.delivered));
  if (units <= 0) return null;
  const pay = Math.round(units * (state.systems.market.prices[partner.resourceId] ?? 0) * partnerRules(state).price);
  const taken = { ...state, resources: { ...state.resources, [partner.resourceId]: (state.resources[partner.resourceId] ?? 0) - units } };
  const paid = payIsk(taken, saleSource(partner.resourceId), pay, { resourceId: partner.resourceId });
  return change(paid, corpId, { delivered: partner.delivered + units });
}

/** <summary>True while a partner pays: nothing was missed since the last full delivery.</summary> */
export function partnerPays(partner: Partner): boolean {
  return partner.daysMissed === 0;
}

/** <summary>Pays partners' shares by the hour, takes a full day's delivery from HQ stock when it is there, and closes each day.</summary> */
export function tickPartners(state: GameState, nowMs: number): { state: GameState; news: PathNews[] } {
  if (partnersOf(state).length === 0) return { state, news: [] };
  const news: PathNews[] = [];
  const hours = Math.max(0, nowMs - state.lastUpdatedAt) / HOUR_MS;
  let s = state;
  for (const { corpId } of partnersOf(state)) {
    let partner = partnersOf(s).find(entry => entry.corpId === corpId)!;
    if (partnerPays(partner)) s = payIsk(s, 'trade', partner.payPerHour * hours);
    const left = partner.unitsPerDay - partner.delivered;
    if (left > 0 && (s.resources[partner.resourceId] ?? 0) >= left) s = deliverToPartner(s, corpId) ?? s;
    partner = partnersOf(s).find(entry => entry.corpId === corpId)!;
    if (nowMs < partner.dayEndsAt) continue;
    const name = npcCorpLabel(s, corpId);
    const good = RESOURCE_REGISTRY[partner.resourceId]?.name ?? partner.resourceId;
    const met = partner.delivered >= partner.unitsPerDay;
    const missed = met ? 0 : partner.daysMissed + 1;
    const { patience } = partnerRules(s);
    if (missed >= patience) {
      s = dropPartner(s, corpId) ?? s;
      news.push({ title: `${name} is no longer a partner`, body: `${patience} days passed without a full delivery of ${good}.`, at: nowMs, tone: 'bad', toast: true });
      continue;
    }
    const terms = partnerTerms(s, corpId);
    s = change(s, corpId, {
      delivered: 0, dayEndsAt: partner.dayEndsAt + DAY_MS, daysMissed: missed, daysKept: partner.daysKept + (met ? 1 : 0),
      ...(terms ? { payPerHour: terms.payPerHour, unitsPerDay: terms.unitsPerDay } : {}),
    });
    const home = npcCorpById(s.galaxy.seed, corpId)?.homeId;
    if (met && home) s = earnInfluence(s, home, PARTNER_INFLUENCE);
    if (!met) news.push({ title: `${name}: delivery missed`, body: `${Math.floor(partner.delivered).toLocaleString()} of ${partner.unitsPerDay.toLocaleString()} ${good}. Pay of ${formatCredits(partner.payPerHour)}/h stops until a full day's delivery.`, at: nowMs, tone: 'bad' });
  }
  return { state: raisePath(s, 'partnersAtOnce', partnersOf(s).filter(partner => partner.daysKept > 0 && partnerPays(partner)).length), news };
}
