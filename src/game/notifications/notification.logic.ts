import { MANUFACTURING_RECIPES } from '@/game/systems/manufacturing/manufacturing.config';
import { RESOURCE_REGISTRY } from '@/game/resources/resourceRegistry';
import { getSystemById } from '@/game/galaxy/galaxy.gen';
import { FACTION_DEFINITIONS } from '@/game/systems/factions/faction.config';
import { formatCredits } from '@/game/resources/resourceRegistry';
import { chartedName } from '@/game/galaxy/charted';
import { NPC_LANE_CLOSE_HOURS, NPC_LANE_GROW_HOURS, type NpcLaneNews } from '@/game/systems/market/npcTrade';
import { NPC_SPECIALITY_LABEL, npcCorpById, npcCorpLabel } from '@/game/systems/corporations/npcCorps';
import type { NpcCorpNews } from '@/game/systems/corporations/npcCorpLife';
import { SITE_WORDS, findText, reportBody, reportTitle, siteNeeds } from '@/game/selectors/surveyText';
import { routeLossCause } from '@/game/selectors/routeHealth';

import type { TickResult } from '@/game/core/tickRunner';
import type { RecruitmentOfferDirective } from '@/game/progression/recruitmentAdvisor';
import type { CombatLogEntry } from '@/types/combat.types';
import type { PathNews } from '@/types/paths.types';
import type { DiscoveryEntry, GameState, NotificationEntry, NotificationFocusTarget, SurveyReport } from '@/types/game.types';

const MAX_NOTIFICATION_ENTRIES = 250;

function createNotificationId(prefix: string, index: number) {
  return `ntf-${prefix}-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

function createEntry(
  index: number,
  payload: Omit<NotificationEntry, 'id' | 'readAt' | 'archivedAt'>,
): NotificationEntry {
  return {
    id: createNotificationId(payload.sourceSystem, index),
    readAt: null,
    archivedAt: null,
    ...payload,
  };
}

function humanList(items: string[]) {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function totalLifetimeSales(state: GameState) {
  return Object.values(state.systems.market.lifetimeSold).reduce((sum, value) => sum + value, 0);
}

function cargoUsed(cargoHold: Record<string, number> | undefined) {
  return Object.values(cargoHold ?? {}).reduce((sum, amount) => sum + amount, 0);
}

function buildFocusTarget(panelId: NotificationFocusTarget['panelId'], entityType: NotificationFocusTarget['entityType'], entityId: string, panelSection?: string, parentEntityId?: string): NotificationFocusTarget {
  return { panelId, entityType, entityId, panelSection, parentEntityId };
}

function getNewCombatEntries(previousState: GameState, nextState: GameState): CombatLogEntry[] {
  const previousIds = new Set((previousState.systems.fleet.combatLog ?? []).map(entry => entry.id));
  return (nextState.systems.fleet.combatLog ?? []).filter(entry => !previousIds.has(entry.id));
}

function lostCargoText(lost: Record<string, number>): string {
  const entries = Object.entries(lost).filter(([, amount]) => amount > 0);
  const nameOf = (resourceId: string) => RESOURCE_REGISTRY[resourceId]?.name ?? resourceId;
  if (entries.length === 1) return `${Math.round(entries[0][1]).toLocaleString()} ${nameOf(entries[0][0])}`;
  const total = entries.reduce((sum, [, amount]) => sum + amount, 0);
  return `${Math.round(total).toLocaleString()} units of ${entries.map(([resourceId]) => nameOf(resourceId)).join(', ')}`;
}

function newSurveyReports(previousState: GameState, nextState: GameState): SurveyReport[] {
  const known = new Set((previousState.systems.fleet.surveyReports ?? []).map(report => report.id));
  return (nextState.systems.fleet.surveyReports ?? []).filter(report => !known.has(report.id));
}

function getNewDiscoveries(previousState: GameState, nextState: GameState): DiscoveryEntry[] {
  const previousIds = new Set((previousState.systems.fleet.discoveries ?? []).map(entry => entry.id));
  return (nextState.systems.fleet.discoveries ?? []).filter(entry => !previousIds.has(entry.id));
}

export function appendNotificationEntries(existingEntries: NotificationEntry[], nextEntries: NotificationEntry[]) {
  return [...nextEntries, ...existingEntries].slice(0, MAX_NOTIFICATION_ENTRIES);
}

export function shouldToastNotification(entry: NotificationEntry) {
  if (entry.severity === 'critical') return true;
  if (entry.kind === 'alert') return true;
  if (entry.category === 'progression') return true;
  if (entry.category === 'exploration') return true;
  if (entry.category === 'industry' && entry.severity === 'success') return true;
  return false;
}

const NPC_NEWS: Record<NpcLaneNews['kind'], { title: (good: string, who: string) => string; body: (lane: string) => string }> = {
  opened: { title: (good, who) => `${who} opened a ${good} route`, body: lane => `${lane}. It grows to full size over ${NPC_LANE_GROW_HOURS} hours.` },
  full: { title: (good, who) => `${who}: ${good} route at full size`, body: lane => `${lane}.` },
  closed: { title: (good, who) => `${who}: ${good} route is closing`, body: lane => `${lane}. Its last convoys leave within ${NPC_LANE_CLOSE_HOURS} hours.` },
  'pushed-out': { title: (good, who) => `You pushed ${who} out of ${good}`, body: lane => `${lane}. They stay away while you keep trading there.` },
  returning: { title: (good, who) => `${who}: returning to ${good}`, body: lane => `${lane}. The route is growing back.` },
};

/** <summary>Activity entries for news about NPC trade routes the player also trades on. When one route has several items, only the latest is kept.</summary> */
export function npcNewsEntries(state: GameState, news: readonly NpcLaneNews[]): NotificationEntry[] {
  const latest = new Map(news.map(item => [item.laneId, item]));
  return [...latest.values()].map((item, index) => {
    const good = RESOURCE_REGISTRY[item.good]?.name ?? item.good;
    const name = (id: string) => chartedName(state.galaxy, getSystemById(state.galaxy.seed, id));
    const text = NPC_NEWS[item.kind];
    return createEntry(index, {
      category: 'economy',
      kind: 'update',
      severity: item.kind === 'pushed-out' ? 'success' : 'info',
      title: text.title(good, npcCorpLabel(state, item.corpId)),
      body: text.body(`${name(item.fromId)} to ${name(item.toId)}`),
      createdAt: item.at,
      sourceSystem: 'npc-trade',
      sourceKey: item.laneId,
      actionLabel: 'Show on map',
      focusTarget: buildFocusTarget('starmap', 'system', item.fromId),
    });
  });
}

/** <summary>Activity entries for news about NPC corporations. Growth and shrinking of one corporation are told once, from the first size to the last.</summary> */
export function npcCorpNewsEntries(state: GameState, news: readonly NpcCorpNews[]): NotificationEntry[] {
  const told = new Map<string, NpcCorpNews>();
  for (const item of news) {
    const key = `${item.corpId}|${item.kind === 'identified' ? 'identified' : 'size'}`;
    const was = told.get(key)?.was ?? item.was;
    told.set(key, { ...item, was, kind: item.kind === 'identified' ? 'identified' : item.routes >= was ? 'grew' : 'shrank' });
  }
  return [...told.values()].filter(item => item.kind === 'identified' || item.routes !== item.was).map((item, index) => {
    const corp = npcCorpById(state.galaxy.seed, item.corpId);
    const name = corp?.name ?? item.corpId;
    const change = item.was > 0 ? ` (${item.routes > item.was ? '+' : '−'}${Math.round((Math.abs(item.routes - item.was) / item.was) * 100)}%)` : '';
    return createEntry(index, {
      category: 'economy',
      kind: 'update',
      severity: item.kind === 'identified' ? 'success' : 'info',
      title: item.kind === 'identified' ? `Identified: ${name}` : `${name} ${item.kind === 'grew' ? 'is growing' : 'is shrinking'}`,
      body: item.kind === 'identified'
        ? `${corp?.factionId ? FACTION_DEFINITIONS[corp.factionId].name : 'Independent'}. Trades mostly in ${corp ? NPC_SPECIALITY_LABEL[corp.speciality].toLowerCase() : 'goods'}.`
        : `${item.was} → ${item.routes} routes${change}.`,
      createdAt: item.at,
      sourceSystem: 'npc-corp',
      sourceKey: item.corpId,
      actionLabel: 'Open corporation',
      focusTarget: buildFocusTarget('corporations', 'panel', item.corpId),
    });
  });
}

/** <summary>Activity entries for what ranks, loans, contracts and charters did.</summary> */
export function pathNewsEntries(news: readonly PathNews[]): NotificationEntry[] {
  return news.map((item, index) => createEntry(index, {
    category: item.toast ? 'progression' : 'economy',
    kind: item.tone === 'bad' ? 'alert' : 'update',
    severity: item.tone === 'good' ? 'success' : item.tone === 'bad' ? 'warning' : 'info',
    title: item.title,
    body: item.body,
    createdAt: item.at,
    sourceSystem: 'paths',
    sourceKey: item.title,
    actionLabel: item.tree ? 'Open the skill tree' : item.systemId ? 'Show on map' : 'Open Paths',
    focusTarget: item.tree ? buildFocusTarget('tree', 'panel', item.tree) : item.systemId ? buildFocusTarget('starmap', 'system', item.systemId) : buildFocusTarget('paths', 'panel', 'path-ranks'),
  }));
}

export function buildTickNotifications(
  previousState: GameState,
  nextState: GameState,
  tickResult: TickResult,
  directives: RecruitmentOfferDirective[],
) {
  const entries: NotificationEntry[] = [];
  let index = 0;

  const newlyUnlocked = Object.keys(nextState.unlocks).filter(unlockId => nextState.unlocks[unlockId] && !previousState.unlocks[unlockId]);
  if (newlyUnlocked.length > 0) {
    entries.push(createEntry(index++, {
      category: 'progression',
      kind: 'alert',
      severity: 'success',
      title: newlyUnlocked.length === 1 ? 'New system unlocked' : 'New unlocks available',
      body: newlyUnlocked.length === 1
        ? `${newlyUnlocked[0].replace(/^system-/, '').replace(/-/g, ' ')} is now online.`
        : `${humanList(newlyUnlocked.slice(0, 3).map(unlockId => unlockId.replace(/^system-/, '').replace(/-/g, ' ')))} are now online.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'progression',
      sourceKey: newlyUnlocked[0],
      actionLabel: 'Review unlocks',
      focusTarget: buildFocusTarget('overview', 'panel', 'overview-guidance'),
    }));
  }

  const completedManufacturingEntries = Object.entries(tickResult.completedManufacturing);
  if (completedManufacturingEntries.length > 0) {
    const labels = completedManufacturingEntries.map(([recipeId, qty]) => {
      const recipeName = MANUFACTURING_RECIPES[recipeId]?.name ?? recipeId;
      return qty > 1 ? `${qty}x ${recipeName}` : recipeName;
    });
    entries.push(createEntry(index++, {
      category: 'industry',
      kind: 'update',
      severity: 'success',
      title: 'Manufacturing complete',
      body: `${humanList(labels.slice(0, 3))} finished in your production queue.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'manufacturing',
      sourceKey: completedManufacturingEntries[0][0],
      actionLabel: 'Open jobs',
      focusTarget: buildFocusTarget('manufacturing', 'panel', 'manufacturing-jobs', 'jobs'),
    }));
  }

  for (const job of tickResult.completedResearch) {
    const blueprintItemId = nextState.systems.manufacturing.blueprints.find(blueprint => blueprint.id === job.blueprintId)?.itemId;
    const blueprintName = (blueprintItemId && MANUFACTURING_RECIPES[blueprintItemId]?.name) ?? job.blueprintId;
    entries.push(createEntry(index++, {
      category: 'industry',
      kind: 'message',
      severity: 'success',
      title: 'Research complete',
      body: `${blueprintName} research reached level ${job.targetLevel}.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'manufacturing',
      sourceKey: job.blueprintId,
      actionLabel: 'Open blueprints',
      focusTarget: buildFocusTarget('manufacturing', 'panel', 'manufacturing-blueprints', 'blueprints'),
    }));
  }

  for (const job of tickResult.completedCopies) {
    const blueprintItemId = nextState.systems.manufacturing.blueprints.find(blueprint => blueprint.id === job.blueprintId)?.itemId;
    const blueprintName = (blueprintItemId && MANUFACTURING_RECIPES[blueprintItemId]?.name) ?? job.blueprintId;
    entries.push(createEntry(index++, {
      category: 'industry',
      kind: 'message',
      severity: 'success',
      title: 'Blueprint copies ready',
      body: `${job.runs}-run copies of ${blueprintName} are available.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'manufacturing',
      sourceKey: job.blueprintId,
      actionLabel: 'Open blueprints',
      focusTarget: buildFocusTarget('manufacturing', 'panel', 'manufacturing-blueprints', 'blueprints'),
    }));
  }

  for (const batch of tickResult.completedReprocessing) {
    const oreName = RESOURCE_REGISTRY[batch.oreId]?.name ?? batch.oreId;
    entries.push(createEntry(index++, {
      category: 'industry',
      kind: 'update',
      severity: 'info',
      title: 'Refinery batch complete',
      body: `${batch.amount.toLocaleString()} units of ${oreName} were refined into minerals.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'reprocessing',
      sourceKey: batch.oreId,
      actionLabel: 'Open refinery',
      focusTarget: buildFocusTarget('reprocessing', 'panel', 'reprocessing-panel'),
    }));
  }

  for (const credit of tickResult.relievedEvents ?? []) {
    const place = getSystemById(nextState.galaxy.seed, credit.centerSystemId).name;
    const goodName = RESOURCE_REGISTRY[credit.goods[0]]?.name ?? credit.goods[0];
    const what = credit.kind === 'boom' ? 'construction boom' : `${goodName} ${credit.kind}`;
    const how = credit.kind === 'glut' ? 'Your purchases cleared the flooded markets' : 'Your deliveries refilled the markets';
    const standing = credit.factionId ? ` and +${credit.standing} standing with ${FACTION_DEFINITIONS[credit.factionId]?.name ?? credit.factionId}` : '';
    entries.push(createEntry(index++, {
      category: 'economy',
      kind: 'message',
      severity: 'success',
      title: `You ended the ${what}`,
      body: `${how} around ${place}. Reward: ${formatCredits(credit.isk)}${standing}.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'market',
      sourceKey: credit.eventId,
      actionLabel: 'Show on map',
      focusTarget: buildFocusTarget('starmap', 'system', credit.centerSystemId),
    }));
  }

  for (const post of tickResult.raidedPosts ?? []) {
    entries.push(createEntry(index++, {
      category: 'economy',
      kind: 'alert',
      severity: 'warning',
      title: `Raiders damaged ${post.name}`,
      body: 'It has stopped working until you repair it. The post itself is safe.',
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'posts',
      sourceKey: post.id,
      actionLabel: 'Show on map',
      focusTarget: buildFocusTarget('starmap', 'system', post.systemId),
    }));
  }

  entries.push(...npcCorpNewsEntries(nextState, tickResult.npcCorpNews ?? []), ...npcNewsEntries(nextState, tickResult.npcNews ?? []), ...pathNewsEntries(tickResult.pathNews ?? []));

  for (const directive of directives) {
    entries.push(createEntry(index++, {
      category: 'progression',
      kind: 'alert',
      severity: 'warning',
      title: directive.sourceLabel,
      body: directive.recommendationReason,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'recruitment',
      sourceKey: directive.milestoneId,
      actionLabel: 'Open recruitment',
      focusTarget: buildFocusTarget('fleet', 'panel', 'fleet-operations', 'operations'),
    }));
  }

  for (const [fleetId, fleet] of Object.entries(nextState.systems.fleet.fleets)) {
    const previousFleet = previousState.systems.fleet.fleets[fleetId];
    if (!previousFleet) continue;
    const isMiningAutomationArrival = Boolean(previousFleet.miningOriginSystemId || fleet.miningOriginSystemId);
    if (previousFleet.currentSystemId !== fleet.currentSystemId && !isMiningAutomationArrival) {
      const systemName = (() => {
        try {
          return getSystemById(nextState.galaxy.seed, fleet.currentSystemId).name;
        } catch {
          return fleet.currentSystemId;
        }
      })();
      entries.push(createEntry(index++, {
        category: 'fleet',
        kind: 'update',
        severity: 'info',
        title: `${fleet.name} arrived`,
        body: `${fleet.name} reached ${systemName}.`,
        createdAt: nextState.lastUpdatedAt,
        sourceSystem: 'fleet-travel',
        sourceKey: fleetId,
        actionLabel: 'Open fleet',
        focusTarget: buildFocusTarget('fleet', 'fleet', fleetId, 'fleets'),
      }));
    }

    const previousWings = new Map((previousFleet.wings ?? []).map(wing => [wing.id, wing]));
    for (const wing of fleet.wings ?? []) {
      const previousWing = previousWings.get(wing.id);
      if (!previousWing) continue;
      const completedDelivery = previousWing.isDispatched && !wing.isDispatched && cargoUsed(previousWing.cargoHold) > 0 && cargoUsed(wing.cargoHold) === 0;
      if (completedDelivery) {
        entries.push(createEntry(index++, {
          category: 'fleet',
          kind: 'message',
          severity: 'success',
          title: `${wing.name} completed delivery`,
          body: `${wing.name} returned from its HQ run and emptied its cargo into corporation inventory.`,
          createdAt: nextState.lastUpdatedAt,
          sourceSystem: 'fleet-logistics',
          sourceKey: wing.id,
          actionLabel: 'Inspect wing',
          focusTarget: buildFocusTarget('fleet', 'wing', wing.id, 'fleets', fleetId),
        }));
      }
    }
  }

  for (const combatEntry of getNewCombatEntries(previousState, nextState)) {
    entries.push(createEntry(index++, {
      category: 'combat',
      kind: combatEntry.victory ? 'update' : 'alert',
      severity: combatEntry.victory ? 'success' : 'warning',
      title: combatEntry.cargoLost ? 'Pirates took cargo' : combatEntry.victory ? 'Combat victory' : 'Combat losses sustained',
      body: combatEntry.cargoLost
        ? `${combatEntry.npcName.replace(/ \((Ambush|Raid)\)$/, '')} ${combatEntry.npcName.endsWith('(Raid)') ? 'raided' : 'ambushed'} ${combatEntry.fleetName} in ${combatEntry.systemName} and took ${lostCargoText(combatEntry.cargoLost)}.`
        : combatEntry.victory
          ? `${combatEntry.fleetName} defeated ${combatEntry.npcName} in ${combatEntry.systemName}${combatEntry.bountyEarned > 0 ? ` and earned ${formatCredits(combatEntry.bountyEarned)}` : ''}.`
          : `${combatEntry.fleetName} was forced off by ${combatEntry.npcName} in ${combatEntry.systemName}.`,
      createdAt: combatEntry.timestamp,
      sourceSystem: 'combat',
      sourceKey: combatEntry.id,
      actionLabel: 'Open combat log',
      focusTarget: buildFocusTarget('fleet', 'fleet', combatEntry.fleetId, 'fleets'),
    }));
  }

  const reports = newSurveyReports(previousState, nextState);
  for (const report of reports) {
    entries.push(createEntry(index++, {
      category: 'exploration',
      kind: 'update',
      severity: report.worked.length + report.left.length > 0 ? 'success' : 'info',
      title: reportTitle(report),
      body: reportBody(nextState, report),
      createdAt: report.timestamp,
      sourceSystem: 'exploration',
      sourceKey: report.id,
      actionLabel: 'Open system',
      focusTarget: buildFocusTarget('system', 'system', report.systemId),
    }));
  }

  const reported = new Set(reports.map(report => report.systemId));
  const finds = getNewDiscoveries(previousState, nextState).filter(find => !reported.has(find.systemId));
  const workedSites = new Set(finds.filter(find => find.loot).map(find => find.id.replace(/^work-/, '')));
  for (const find of finds) {
    if (find.loot ? find.anomalyType === 'combat-site' : workedSites.has(find.id.replace(/^disc-/, ''))) continue;
    const what = SITE_WORDS[find.anomalyType][0];
    const gained = find.loot ? findText(nextState, find.loot, find.credits ?? 0) : '';
    entries.push(createEntry(index++, {
      category: 'exploration',
      kind: find.loot ? 'update' : 'alert',
      severity: 'success',
      title: `${find.systemName}: ${what} ${find.loot ? 'worked' : 'found'}`,
      body: find.loot ? `${find.fleetName ?? 'A fleet'}: ${gained || 'nothing of value'}.` : `${find.anomalyName}, ${siteNeeds(nextState, find.anomalyType)}.`,
      createdAt: find.timestamp,
      sourceSystem: 'exploration',
      sourceKey: find.id,
      actionLabel: 'Open system',
      focusTarget: buildFocusTarget('system', 'system', find.systemId),
    }));
  }

  const previousLifetimeSales = totalLifetimeSales(previousState);
  const nextLifetimeSales = totalLifetimeSales(nextState);
  if (previousLifetimeSales <= 0 && nextLifetimeSales > 0) {
    entries.push(createEntry(index++, {
      category: 'economy',
      kind: 'alert',
      severity: 'success',
      title: 'First sale completed',
      body: 'Your corporation has made its first sale. The marks are in your bank.',
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'market',
      sourceKey: 'first-sale',
      actionLabel: 'Open market',
      focusTarget: buildFocusTarget('market', 'panel', 'market-listings', 'listings'),
    }));
  } else if (nextLifetimeSales - previousLifetimeSales >= 10_000) {
    entries.push(createEntry(index++, {
      category: 'economy',
      kind: 'message',
      severity: 'info',
      title: 'Market sales posted',
      body: `Recent sales brought in ${Math.round(nextLifetimeSales - previousLifetimeSales).toLocaleString()} mk.`,
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'market',
      sourceKey: 'market-sales',
      actionLabel: 'Open market',
      focusTarget: buildFocusTarget('market', 'panel', 'market-listings', 'listings'),
    }));
  }

  const stillFlying = new Set((nextState.systems.market.shipments ?? []).map(shipment => shipment.id));
  for (const shipment of previousState.systems.market.shipments ?? []) {
    if (stillFlying.has(shipment.id)) continue;
    entries.push(createEntry(index++, {
      category: 'economy',
      kind: 'update',
      severity: 'success',
      title: `Courier arrived at ${getSystemById(nextState.galaxy.seed, shipment.toSystemId).name}`,
      body: Object.entries(shipment.goods).map(([id, lot]) => `${Math.floor(lot.units).toLocaleString()} ${RESOURCE_REGISTRY[id]?.name ?? id}`).join(', '),
      createdAt: nextState.lastUpdatedAt,
      sourceSystem: 'market',
      sourceKey: shipment.id,
      actionLabel: 'Show on map',
      focusTarget: buildFocusTarget('starmap', 'system', shipment.toSystemId),
    }));
  }

  for (const route of nextState.systems.fleet.tradeRoutes) {
    const previousRoute = previousState.systems.fleet.tradeRoutes.find(candidate => candidate.id === route.id);
    if (!previousRoute) continue;
    if (route.totalRunsCompleted > previousRoute.totalRunsCompleted && route.lastRunProfit !== null) {
      entries.push(createEntry(index++, {
        category: 'economy',
        kind: 'update',
        severity: route.lastRunProfit > 0 ? 'success' : 'warning',
        title: `${route.name} completed a run`,
        body: route.lastRunProfit > 0
          ? `${route.name} made ${Math.round(route.lastRunProfit).toLocaleString()} mk on its latest run.`
          : `${route.name} finished a run without a profit.`,
        createdAt: nextState.lastUpdatedAt,
        sourceSystem: 'trade-routes',
        sourceKey: route.id,
        actionLabel: 'Open routes',
        focusTarget: buildFocusTarget('market', 'panel', 'market-routes', 'routes'),
      }));
    }
    const pausedNow = route.pausedForLoss && !previousRoute.pausedForLoss;
    const resumedNow = previousRoute.pausedForLoss && route.enabled && !route.pausedForLoss;
    const losingUnwatched = route.enabled && route.autoPause === false && route.health === 'losing' && previousRoute.health !== 'losing';
    if (pausedNow || losingUnwatched) {
      entries.push(createEntry(index++, {
        category: 'economy',
        kind: 'alert',
        severity: 'warning',
        title: pausedNow ? `${route.name} paused: its next run would lose money` : `${route.name} is losing money`,
        body: `${routeLossCause(nextState, route)} ${pausedNow ? 'It restarts by itself once the margin has been healthy for half an hour.' : 'Auto-pause is off for this route, so it keeps running.'}`,
        createdAt: nextState.lastUpdatedAt,
        sourceSystem: 'trade-routes',
        sourceKey: route.id,
        actionLabel: 'Open routes',
        focusTarget: buildFocusTarget('market', 'panel', 'market-routes', 'routes'),
      }));
    }
    if (resumedNow) {
      entries.push(createEntry(index++, {
        category: 'economy',
        kind: 'update',
        severity: 'success',
        title: `${route.name} is running again`,
        body: `Its margin has been healthy for half an hour, so it picked up where it left off.`,
        createdAt: nextState.lastUpdatedAt,
        sourceSystem: 'trade-routes',
        sourceKey: route.id,
        actionLabel: 'Open routes',
        focusTarget: buildFocusTarget('market', 'panel', 'market-routes', 'routes'),
      }));
    }
  }

  const toastIds = entries.filter(shouldToastNotification).map(entry => entry.id);
  return { entries, toastIds };
}