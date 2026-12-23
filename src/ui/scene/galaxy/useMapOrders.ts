import { useCallback } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { useUiStore } from '@/stores/uiStore';
import type { LeadOrder, PathsTab } from '@/game/selectors/leads';

/** <summary>What happened when the player gave an order from the map.</summary> */
export interface MapOrderOutcome {
  ok: boolean;
  text: string;
}

const SUCCESS_TEXT: Record<LeadOrder['type'], (fleetName: string) => string> = {
  mine: fleetName => `${fleetName} is mining now.`,
  mineAt: fleetName => `${fleetName} is on its way and starts mining when it arrives.`,
  move: fleetName => `${fleetName} is on its way.`,
  explore: fleetName => `${fleetName} is on it. Follow the scan under Running.`,
  haul: fleetName => `${fleetName} is flying its ore to HQ.`,
  dispatch: fleetName => `${fleetName}'s haulers are taking the ore to HQ.`,
  trade: fleetName => `Route started. ${fleetName} will keep flying it.`,
  patrol: fleetName => `${fleetName} is on patrol.`,
  escort: fleetName => `${fleetName} is on its way to join as a security wing.`,
  endCombat: fleetName => `${fleetName} has stopped fighting.`,
  cancelMove: fleetName => `${fleetName} will halt at its next system.`,
  toggleRoute: () => 'Route updated.',
  advancePost: () => 'Post updated.',
  sell: () => 'Sold. The marks are in your bank.',
  buy: () => 'Bought.',
  autoSell: () => 'Auto-sell is on. You can change it in the market.',
  licence: () => 'Licence bought. What it opens is open now.',
  refine: () => 'The refinery is on it.',
  build: () => 'The factory is on it.',
  research: () => 'The lab is on it.',
  copyBlueprint: () => 'The lab is copying the blueprint.',
  deploy: () => 'Deployed. The ship is in space and ready to join a fleet.',
  joinFleet: fleetName => `The Hauler joined ${fleetName} as a hauling wing.`,
  formFleet: () => 'New fleet formed. It is ready for orders.',
  mergeFleet: fleetName => `${fleetName} is on its way to join the other fleet.`,
  reinforce: fleetName => `The ship is on its way to join ${fleetName}.`,
  buyList: () => 'Bought. The factory can start.',
  changeRoute: () => 'Route changed. It starts once the fleet is back and empty.',
  acceptContract: fleetName => fleetName ? `Contract taken. ${fleetName} is on it.` : 'Order taken. Hand the goods over in Paths.',
  deliverContract: () => 'Handed over. The marks are in your bank.',
  hunt: fleetName => `${fleetName} is hunting.`,
  assault: fleetName => `${fleetName} is on its way to the stronghold.`,
  chart: fleetName => `${fleetName} is charting the constellation.`,
  expedition: fleetName => `${fleetName} is off on its expedition.`,
  loan: () => 'Borrowed. The marks are in your bank.',
  addPartner: () => 'Partnership started.',
  partnerDeliver: () => 'Delivered.',
  supplyLine: fleetName => `${fleetName} is running the supply line.`,
  claim: () => 'Claimed. The belt is rich now.',
  openCharter: () => 'Charter opened.',
  buyPoint: () => 'Point bought. Spend it in Paths.',
  openPaths: () => 'Opened in Paths.',
};

const game = () => useGameStore.getState();

/** <summary>Opens the Paths panel on one of its tabs.</summary> */
export function openPaths(tab: PathsTab): void {
  useUiStore.getState().setPanelState('paths', { tab });
  useUiStore.getState().navigate('paths');
}

/** <summary>The text shown when an order is no longer possible.</summary> */
export const ORDER_FAILED_TEXT = 'That can no longer be done. Things have changed since it was offered.';

/**
 * <summary>Gives orders picked on the map to the game, for leads and system actions alike.</summary>
 * <returns>A function that carries out an order and reports what happened, naming the fleet involved.</returns>
 */
export function useMapOrders() {
  const assignWingToMiningBelt = useGameStore(s => s.assignWingToMiningBelt);
  const issueFleetGroupOrder = useGameStore(s => s.issueFleetGroupOrder);
  const cancelFleetGroupOrder = useGameStore(s => s.cancelFleetGroupOrder);
  const haulFleetToHQ = useGameStore(s => s.haulFleetToHQ);
  const dispatchHaulingWingToHQ = useGameStore(s => s.dispatchHaulingWingToHQ);
  const createTradeRoute = useGameStore(s => s.createTradeRoute);
  const toggleTradeRoute = useGameStore(s => s.toggleTradeRoute);
  const issuePatrolOrder = useGameStore(s => s.issuePatrolOrder);
  const sendFleetToJoin = useGameStore(s => s.sendFleetToJoin);
  const cancelCombatOrder = useGameStore(s => s.cancelCombatOrder);
  const advancePost = useGameStore(s => s.advancePost);
  const sellResource = useGameStore(s => s.sellResource);
  const buyResourceFromSystem = useGameStore(s => s.buyResourceFromSystem);
  const toggleAutoSell = useGameStore(s => s.toggleAutoSell);
  const setAutoSellThreshold = useGameStore(s => s.setAutoSellThreshold);
  const queueReprocessing = useGameStore(s => s.queueReprocessing);
  const queueManufacturing = useGameStore(s => s.queueManufacturing);
  const deployShip = useGameStore(s => s.deployShip);
  const addShipToFleet = useGameStore(s => s.addShipToFleet);
  const createFleetWing = useGameStore(s => s.createFleetWing);
  const assignShipToWing = useGameStore(s => s.assignShipToWing);
  const createPlayerFleet = useGameStore(s => s.createPlayerFleet);
  const exploreSystem = useGameStore(s => s.exploreSystem);
  const sendFleetToMine = useGameStore(s => s.sendFleetToMine);
  const changeTradeRoute = useGameStore(s => s.changeTradeRoute);

  return useCallback((order: LeadOrder, fleetName: string): MapOrderOutcome => {
    let ok = false;
    switch (order.type) {
      case 'mine': ok = assignWingToMiningBelt(order.fleetId, order.wingId, order.beltId); break;
      case 'mineAt': ok = sendFleetToMine(order.fleetId, order.wingId, order.beltId, order.systemId); break;
      case 'move': ok = issueFleetGroupOrder(order.fleetId, order.destinationId, 'shortest'); break;
      case 'explore': ok = exploreSystem(order.fleetId, order.systemId); break;
      case 'haul': ok = haulFleetToHQ(order.fleetId); break;
      case 'dispatch': ok = dispatchHaulingWingToHQ(order.fleetId); break;
      case 'patrol': ok = issuePatrolOrder(order.fleetId, order.systemId); break;
      case 'escort': ok = sendFleetToJoin(order.fleetId, order.targetFleetId); break;
      case 'endCombat': ok = cancelCombatOrder(order.fleetId); break;
      case 'cancelMove': ok = cancelFleetGroupOrder(order.fleetId); break;
      case 'advancePost': ok = advancePost(order.systemId); break;
      case 'sell': ok = sellResource(order.resourceId, order.amount, order.systemId); break;
      case 'licence': ok = game().buyLicence(order.id); break;
      case 'refine': ok = queueReprocessing(order.oreId, order.amount); break;
      case 'build': ok = order.blueprintId ? game().queueManufacturingWithBpc(order.recipeId, order.quantity, order.blueprintId) : queueManufacturing(order.recipeId, order.quantity); break;
      case 'research': ok = game().researchBlueprint(order.blueprintId); break;
      case 'copyBlueprint': ok = game().copyBlueprint(order.blueprintId, order.runs); break;
      case 'deploy': ok = deployShip(order.hullId); break;
      case 'joinFleet': {
        ok = addShipToFleet(order.fleetId, order.shipId);
        if (!ok) break;
        const haulingWing = () => useGameStore.getState().state.systems.fleet.fleets[order.fleetId]?.wings?.find(wing => wing.type === 'hauling');
        if (!haulingWing()) createFleetWing(order.fleetId, 'hauling', 'Hauling Wing');
        const wing = haulingWing();
        if (wing) assignShipToWing(order.fleetId, order.shipId, wing.id);
        break;
      }
      case 'formFleet': ok = createPlayerFleet(order.name, [order.shipId], order.wing) !== null; break;
      case 'mergeFleet': ok = sendFleetToJoin(order.fleetId, order.targetFleetId); break;
      case 'reinforce': {
        const fleetId = createPlayerFleet(order.name, [order.shipId], { name: 'Combat Wing', type: 'combat' });
        ok = fleetId !== null && sendFleetToJoin(fleetId, order.targetFleetId);
        break;
      }
      case 'buyList': ok = order.items.map(item => buyResourceFromSystem(item.resourceId, order.systemId, item.amount)).every(Boolean); break;
      case 'acceptContract': ok = game().acceptContract(order.offerId, order.fleetId); break;
      case 'deliverContract': ok = game().deliverContract(order.contractId); break;
      case 'hunt': ok = game().huntLeader(order.fleetId, order.leaderId); break;
      case 'assault': ok = game().assaultStronghold(order.fleetId, order.holdId); break;
      case 'chart': ok = game().chartConstellation(order.fleetId, order.chartKey); break;
      case 'expedition': ok = game().startExpedition(order.fleetId, order.doorId, order.depth, order.supplies); break;
      case 'loan': ok = game().takeLoan(order.amount, order.hours); break;
      case 'addPartner': ok = game().addPartner(order.corpId); break;
      case 'partnerDeliver': ok = game().deliverToPartner(order.corpId); break;
      case 'supplyLine': ok = game().startSupplyLine(order.fleetId, order.recipeId); break;
      case 'claim': ok = game().claimPocket(order.systemId); break;
      case 'openCharter': ok = game().openCharter(order.regionIndex); break;
      case 'buyPoint': ok = game().buyCharterPoint(order.regionIndex); break;
      case 'openPaths': openPaths(order.tab); ok = true; break;
      case 'changeRoute': ok = changeTradeRoute(order.routeId, order.change); break;
      case 'buy': ok = buyResourceFromSystem(order.resourceId, order.systemId, order.amount); break;
      case 'autoSell': {
        setAutoSellThreshold(order.resourceId, order.keep);
        if (!useGameStore.getState().state.systems.market.autoSell?.[order.resourceId]?.enabled) toggleAutoSell(order.resourceId);
        ok = !!useGameStore.getState().state.systems.market.autoSell?.[order.resourceId]?.enabled;
        break;
      }
      case 'toggleRoute': {
        const exists = (useGameStore.getState().state.systems.fleet.tradeRoutes ?? []).some(route => route.id === order.routeId);
        if (exists) toggleTradeRoute(order.routeId);
        ok = exists;
        break;
      }
      case 'trade': ok = createTradeRoute({
        name: order.name,
        fleetId: order.fleetId,
        fromSystemId: order.fromSystemId,
        toSystemId: order.toSystemId,
        resourceId: order.resourceId,
        amountPerRun: order.amountPerRun,
        mode: order.mode,
      }); break;
    }
    return ok ? { ok, text: SUCCESS_TEXT[order.type](fleetName) } : { ok, text: ORDER_FAILED_TEXT };
  }, [addShipToFleet, advancePost, assignShipToWing, assignWingToMiningBelt, cancelCombatOrder, cancelFleetGroupOrder, createFleetWing, createPlayerFleet, createTradeRoute, deployShip, dispatchHaulingWingToHQ, haulFleetToHQ, issueFleetGroupOrder, issuePatrolOrder, sendFleetToJoin, queueManufacturing, queueReprocessing, buyResourceFromSystem, sellResource, setAutoSellThreshold, toggleAutoSell, toggleTradeRoute, exploreSystem, sendFleetToMine, changeTradeRoute]);
}
